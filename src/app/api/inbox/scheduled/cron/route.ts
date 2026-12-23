import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { scanAndNotifyDueTasks } from '@/lib/commerce/server';
import {
  processDueDripEnrollments,
  processDueScheduledBroadcasts,
} from '@/lib/campaigns/server';
import { runScheduledDigests } from '@/lib/analytics/server';
import { sendDueAppointmentReminders } from '@/lib/integrations/server';
import { scanAndNotifySlaBreaches } from '@/lib/inbox/productivity-server';
import { sendMessageToConversation } from '@/lib/whatsapp/send-message';

/**
 * Drain due `scheduled_messages` rows and scan for SLA breaches.
 * Protected by the same `x-cron-secret` header / `AUTOMATION_CRON_SECRET`
 * pattern as `/api/automations/cron`.
 */
function verifyCronSecret(request: Request): NextResponse | null {
  const expected = process.env.AUTOMATION_CRON_SECRET;
  if (!expected) {
    return NextResponse.json({ error: 'cron not configured' }, { status: 503 });
  }
  const supplied = request.headers.get('x-cron-secret') ?? '';
  const suppliedBuf = Buffer.from(supplied);
  const expectedBuf = Buffer.from(expected);
  if (
    suppliedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(suppliedBuf, expectedBuf)
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

async function runCron(request: Request) {
  const authError = verifyCronSecret(request);
  if (authError) return authError;

  const admin = supabaseAdmin();
  const nowIso = new Date().toISOString();

  // 1) Scan open conversations for SLA breaches (once per breach).
  const slaBreached = await scanAndNotifySlaBreaches(admin, new Date(nowIso));

  // 2) Scan pending follow-up tasks due for reminders.
  const tasksDue = await scanAndNotifyDueTasks(admin, new Date(nowIso));

  // 3) Process due drip campaign enrollments.
  const drips = await processDueDripEnrollments(admin, new Date(nowIso));

  // 4) Process due scheduled broadcasts.
  const scheduledBroadcasts = await processDueScheduledBroadcasts(admin, new Date(nowIso));

  // 5) Generate daily digest (and weekly digest on Mondays UTC).
  const digests = await runScheduledDigests(admin, new Date(nowIso));

  // 6) Send upcoming appointment reminders (within next 60 minutes).
  const appointmentReminders = await sendDueAppointmentReminders(admin, new Date(nowIso));

  // 7) Fetch due pending scheduled messages.
  const { data: due, error } = await admin
    .from('scheduled_messages')
    .select('*')
    .eq('status', 'pending')
    .lte('scheduled_for', nowIso)
    .order('scheduled_for', { ascending: true })
    .limit(50);

  if (error) {
    return NextResponse.json(
      { error: error.message, slaBreached, tasksDue, drips, scheduledBroadcasts, digests, appointmentReminders },
      { status: 500 },
    );
  }

  let sent = 0;
  let failed = 0;

  for (const row of due ?? []) {
    // Atomic claim: move pending -> sent tentatively via updated_at guard,
    // or mark cancelled/failed if sending throws. Only one worker succeeds.
    const { data: claimed } = await admin
      .from('scheduled_messages')
      .update({
        status: 'sent',
        sent_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', row.id)
      .eq('status', 'pending')
      .select('id');

    if (!claimed || claimed.length === 0) continue;

    try {
      const isTemplate = row.message_type === 'template';
      await sendMessageToConversation(admin, row.account_id as string, {
        conversationId: row.conversation_id as string,
        whatsappConfigId: (row.whatsapp_config_id as string | null) ?? null,
        messageType: isTemplate ? 'template' : 'text',
        contentText: isTemplate ? undefined : ((row.body as string | null) ?? ''),
        templateName: isTemplate ? ((row.template_name as string | null) ?? undefined) : undefined,
        templateLanguage: isTemplate ? ((row.template_language as string | null) ?? 'en_US') : undefined,
        templateParams:
          isTemplate && Array.isArray(row.template_params)
            ? row.template_params.map(String)
            : undefined,
        senderId: (row.created_by as string | null) ?? null,
      });
      sent++;
    } catch (err) {
      failed++;
      const message = err instanceof Error ? err.message : 'Failed to send scheduled message';
      await admin
        .from('scheduled_messages')
        .update({
          status: 'failed',
          sent_at: null,
          error_message: message.slice(0, 500),
          updated_at: new Date().toISOString(),
        })
        .eq('id', row.id);
    }
  }

  return NextResponse.json({
    processed: sent + failed,
    sent,
    failed,
    slaBreached,
    tasksDue,
    drips,
    scheduledBroadcasts,
    digests,
    appointmentReminders,
  });
}

export async function POST(request: Request) {
  return runCron(request);
}

export async function GET(request: Request) {
  return runCron(request);
}
