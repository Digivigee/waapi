import type { SupabaseClient } from '@supabase/supabase-js';
import { decrypt } from '@/lib/whatsapp/encryption';
import { sendInteractiveList, sendTextMessage } from '@/lib/whatsapp/meta-api';
import { resolveWhatsAppConfig } from '@/lib/whatsapp/resolve-config';
import { resolveContactSendTarget } from '@/lib/whatsapp/wa-identity';
import {
  DEFAULT_BUSINESS_HOURS_SCHEDULE,
  DEFAULT_CSAT_PROMPT,
  DEFAULT_OOO_MESSAGE,
  defaultInboxSettings,
  isOooCooldownExpired,
  isWithinBusinessHours,
  parseCsatReply,
  pickNextRoundRobinAgent,
  type BusinessHoursSchedule,
  type InboxSettings,
} from './productivity';

const PRESENCE_ONLINE_WINDOW_MS = 2 * 60 * 1000;

function normalizeSettingsRow(
  row: Record<string, unknown>,
  accountId: string,
): InboxSettings {
  const rawSched =
    row.business_hours_schedule && typeof row.business_hours_schedule === 'object'
      ? (row.business_hours_schedule as Partial<BusinessHoursSchedule>)
      : {};

  return {
    id: typeof row.id === 'string' ? row.id : undefined,
    account_id: typeof row.account_id === 'string' ? row.account_id : accountId,
    whatsapp_config_id:
      typeof row.whatsapp_config_id === 'string' ? row.whatsapp_config_id : null,
    round_robin_enabled: Boolean(row.round_robin_enabled),
    round_robin_last_user_id:
      typeof row.round_robin_last_user_id === 'string'
        ? row.round_robin_last_user_id
        : null,
    sla_enabled: Boolean(row.sla_enabled),
    sla_first_response_minutes:
      typeof row.sla_first_response_minutes === 'number'
        ? row.sla_first_response_minutes
        : 15,
    business_hours_enabled: Boolean(row.business_hours_enabled),
    business_hours_timezone:
      typeof row.business_hours_timezone === 'string' && row.business_hours_timezone
        ? row.business_hours_timezone
        : 'Asia/Kolkata',
    business_hours_schedule: {
      ...DEFAULT_BUSINESS_HOURS_SCHEDULE,
      ...rawSched,
    },
    ooo_message:
      typeof row.ooo_message === 'string' ? row.ooo_message : DEFAULT_OOO_MESSAGE,
    ooo_cooldown_hours:
      typeof row.ooo_cooldown_hours === 'number' ? row.ooo_cooldown_hours : 12,
    csat_enabled: Boolean(row.csat_enabled),
    csat_prompt_text:
      typeof row.csat_prompt_text === 'string' && row.csat_prompt_text.trim()
        ? row.csat_prompt_text
        : DEFAULT_CSAT_PROMPT,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

/**
 * Load effective inbox productivity settings for an account (and optional
 * per-WhatsApp-number override). Gracefully returns defaults if migration 065
 * hasn't been applied yet or no row exists.
 */
export async function loadEffectiveInboxSettings(
  db: SupabaseClient,
  accountId: string,
  whatsappConfigId?: string | null,
): Promise<InboxSettings> {
  try {
    const { data, error } = await db
      .from('inbox_settings')
      .select('*')
      .eq('account_id', accountId);

    if (error || !Array.isArray(data) || data.length === 0) {
      return defaultInboxSettings(accountId, null);
    }

    const override = whatsappConfigId
      ? data.find((r) => r.whatsapp_config_id === whatsappConfigId)
      : undefined;
    const base = data.find((r) => !r.whatsapp_config_id);
    const chosen = override ?? base;
    return chosen
      ? normalizeSettingsRow(chosen as Record<string, unknown>, accountId)
      : defaultInboxSettings(accountId, null);
  } catch {
    return defaultInboxSettings(accountId, null);
  }
}

async function resolveSendContext(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
  whatsappConfigId?: string | null,
): Promise<{
  configId: string;
  phoneNumberId: string;
  accessToken: string;
  to: string;
} | null> {
  const config =
    (whatsappConfigId
      ? await resolveWhatsAppConfig(db, accountId, { configId: whatsappConfigId })
      : null) ??
    (await resolveWhatsAppConfig(db, accountId, { requireActive: true }));
  if (!config || !config.phone_number_id || !config.access_token) return null;

  const { data: contact } = await db
    .from('contacts')
    .select('id, phone, wa_user_id')
    .eq('id', contactId)
    .maybeSingle();
  if (!contact) return null;

  const target = resolveContactSendTarget(contact);
  if (!target) return null;

  return {
    configId: config.id,
    phoneNumberId: config.phone_number_id,
    accessToken: decrypt(config.access_token),
    to: target.target,
  };
}

/**
 * 1) CSAT Reply Capture — if a survey was requested and hasn't been answered,
 * capture ratings 1–5 (text or interactive `csat_1`..`csat_5`) and send a
 * brief thank-you reply.
 */
export async function tryCaptureCsatReply(params: {
  db: SupabaseClient;
  accountId: string;
  conversationId: string;
  contactId: string;
  whatsappConfigId: string | null;
  text: string | null;
  interactiveReplyId: string | null;
}): Promise<{ captured: boolean; score?: number }> {
  try {
    const { data: conv } = await params.db
      .from('conversations')
      .select('id, csat_requested_at, csat_responded_at')
      .eq('id', params.conversationId)
      .maybeSingle();

    if (!conv?.csat_requested_at || conv.csat_responded_at) {
      return { captured: false };
    }

    const score = parseCsatReply({
      text: params.text,
      interactiveReplyId: params.interactiveReplyId,
    });
    if (!score) return { captured: false };

    const nowIso = new Date().toISOString();
    const { data: updated } = await params.db
      .from('conversations')
      .update({
        csat_score: score,
        csat_responded_at: nowIso,
      })
      .eq('id', params.conversationId)
      .is('csat_responded_at', null)
      .select('id');

    if (!updated || updated.length === 0) return { captured: false };

    const ctx = await resolveSendContext(
      params.db,
      params.accountId,
      params.contactId,
      params.whatsappConfigId,
    );
    if (ctx) {
      const thanks = `Thank you for rating us ${score}/5! We appreciate your feedback.`;
      try {
        const res = await sendTextMessage({
          phoneNumberId: ctx.phoneNumberId,
          accessToken: ctx.accessToken,
          to: ctx.to,
          text: thanks,
        });
        await params.db.from('messages').insert({
          conversation_id: params.conversationId,
          whatsapp_config_id: ctx.configId,
          sender_type: 'bot',
          content_type: 'text',
          content_text: thanks,
          message_id: res.messageId,
          status: 'sent',
        });
      } catch (err) {
        console.warn('[csat] thank-you send failed:', err instanceof Error ? err.message : err);
      }
    }

    return { captured: true, score };
  } catch (err) {
    console.warn('[csat] capture failed:', err instanceof Error ? err.message : err);
    return { captured: false };
  }
}

/**
 * 2) Auto-Assignment (Round-Robin) — assigns an unassigned conversation to
 * the next eligible non-viewer team member, preferring online members from
 * `member_presence`.
 */
export async function tryRoundRobinAssign(params: {
  db: SupabaseClient;
  accountId: string;
  conversationId: string;
  settings: InboxSettings;
}): Promise<string | null> {
  if (!params.settings.round_robin_enabled) return null;

  try {
    const { data: conv } = await params.db
      .from('conversations')
      .select('id, assigned_agent_id')
      .eq('id', params.conversationId)
      .maybeSingle();

    if (!conv || conv.assigned_agent_id) return null;

    const [{ data: profiles }, { data: presence }] = await Promise.all([
      params.db
        .from('profiles')
        .select('user_id, account_role, created_at')
        .eq('account_id', params.accountId)
        .order('created_at', { ascending: true }),
      params.db
        .from('member_presence')
        .select('user_id, status, last_seen_at')
        .eq('account_id', params.accountId)
        .eq('status', 'online'),
    ]);

    const cutoff = Date.now() - PRESENCE_ONLINE_WINDOW_MS;
    const onlineIds = new Set<string>();
    for (const row of presence ?? []) {
      const seenMs = row.last_seen_at ? new Date(row.last_seen_at as string).getTime() : 0;
      if (seenMs >= cutoff && typeof row.user_id === 'string') {
        onlineIds.add(row.user_id);
      }
    }

    const candidates = (profiles ?? []).map((p) => ({
      user_id: p.user_id as string,
      role: p.account_role as string,
      created_at: p.created_at as string | undefined,
    }));

    const picked = pickNextRoundRobinAgent({
      candidates,
      onlineUserIds: onlineIds,
      lastAssignedUserId: params.settings.round_robin_last_user_id,
    });
    if (!picked) return null;

    const { data: updated } = await params.db
      .from('conversations')
      .update({ assigned_agent_id: picked })
      .eq('id', params.conversationId)
      .is('assigned_agent_id', null)
      .select('id');

    if (!updated || updated.length === 0) return null;

    if (params.settings.id) {
      await params.db
        .from('inbox_settings')
        .update({
          round_robin_last_user_id: picked,
          updated_at: new Date().toISOString(),
        })
        .eq('id', params.settings.id);
    }

    return picked;
  } catch (err) {
    console.warn('[round-robin] assign failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * 3) SLA Tracking — sets `sla_due_at` on first inbound or when a closed
 * conversation is re-opened.
 */
export async function updateSlaOnInbound(params: {
  db: SupabaseClient;
  conversationId: string;
  settings: InboxSettings;
  receivedAt: string;
  wasReopened: boolean;
}): Promise<void> {
  if (!params.settings.sla_enabled) return;

  try {
    const { data: conv } = await params.db
      .from('conversations')
      .select('id, sla_due_at, first_agent_reply_at')
      .eq('id', params.conversationId)
      .maybeSingle();
    if (!conv) return;

    const needsTimer = params.wasReopened || !conv.sla_due_at;
    if (!needsTimer) return;

    const baseMs = new Date(params.receivedAt).getTime();
    const validBaseMs = Number.isFinite(baseMs) ? baseMs : Date.now();
    const dueIso = new Date(
      validBaseMs + params.settings.sla_first_response_minutes * 60_000,
    ).toISOString();

    const patch: Record<string, unknown> = {
      sla_due_at: dueIso,
      sla_breached: false,
      sla_breach_notified_at: null,
    };
    if (params.wasReopened) {
      patch.first_agent_reply_at = null;
    }

    await params.db
      .from('conversations')
      .update(patch)
      .eq('id', params.conversationId);
  } catch (err) {
    console.warn('[sla] inbound update failed:', err instanceof Error ? err.message : err);
  }
}

/**
 * 4) Business Hours / OOO Auto-Reply — sends once per cooldown period when
 * current time in the configured timezone is outside business hours.
 */
export async function maybeSendOooReply(params: {
  db: SupabaseClient;
  accountId: string;
  conversationId: string;
  contactId: string;
  whatsappConfigId: string | null;
  settings: InboxSettings;
  now?: Date;
}): Promise<boolean> {
  if (!params.settings.business_hours_enabled) return false;
  const oooText = params.settings.ooo_message?.trim();
  if (!oooText) return false;

  const now = params.now ?? new Date();
  if (
    isWithinBusinessHours(
      params.settings.business_hours_schedule,
      params.settings.business_hours_timezone,
      now,
    )
  ) {
    return false;
  }

  try {
    const { data: conv } = await params.db
      .from('conversations')
      .select('id, last_ooo_sent_at')
      .eq('id', params.conversationId)
      .maybeSingle();
    if (!conv) return false;

    if (
      !isOooCooldownExpired(
        conv.last_ooo_sent_at as string | null | undefined,
        params.settings.ooo_cooldown_hours,
        now,
      )
    ) {
      return false;
    }

    const ctx = await resolveSendContext(
      params.db,
      params.accountId,
      params.contactId,
      params.whatsappConfigId,
    );
    if (!ctx) return false;

    const sent = await sendTextMessage({
      phoneNumberId: ctx.phoneNumberId,
      accessToken: ctx.accessToken,
      to: ctx.to,
      text: oooText,
    });

    await Promise.all([
      params.db
        .from('conversations')
        .update({ last_ooo_sent_at: now.toISOString() })
        .eq('id', params.conversationId),
      params.db.from('messages').insert({
        conversation_id: params.conversationId,
        whatsapp_config_id: ctx.configId,
        sender_type: 'bot',
        content_type: 'text',
        content_text: oooText,
        message_id: sent.messageId,
        status: 'sent',
      }),
    ]);

    return true;
  } catch (err) {
    console.warn('[ooo] send failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Send a CSAT rating survey (interactive list 1–5 with text fallback) when a
 * conversation is closed/resolved and `csat_enabled` is true.
 */
export async function sendCsatSurveyIfEligible(params: {
  db: SupabaseClient;
  accountId: string;
  conversationId: string;
}): Promise<{ sent: boolean; reason?: string }> {
  try {
    const { data: conv } = await params.db
      .from('conversations')
      .select('id, contact_id, whatsapp_config_id, csat_requested_at')
      .eq('id', params.conversationId)
      .eq('account_id', params.accountId)
      .maybeSingle();

    if (!conv) return { sent: false, reason: 'not_found' };
    if (conv.csat_requested_at) return { sent: false, reason: 'already_requested' };

    const settings = await loadEffectiveInboxSettings(
      params.db,
      params.accountId,
      conv.whatsapp_config_id as string | null,
    );
    if (!settings.csat_enabled) return { sent: false, reason: 'disabled' };

    const ctx = await resolveSendContext(
      params.db,
      params.accountId,
      conv.contact_id as string,
      conv.whatsapp_config_id as string | null,
    );
    if (!ctx) return { sent: false, reason: 'no_whatsapp_config' };

    const promptText = settings.csat_prompt_text.trim() || DEFAULT_CSAT_PROMPT;
    let messageId: string | null = null;
    let contentType: 'interactive' | 'text' = 'interactive';

    try {
      const res = await sendInteractiveList({
        phoneNumberId: ctx.phoneNumberId,
        accessToken: ctx.accessToken,
        to: ctx.to,
        bodyText: promptText,
        buttonLabel: 'Rate 1–5',
        sections: [
          {
            title: 'Your Rating',
            rows: [
              { id: 'csat_5', title: '5 — Excellent' },
              { id: 'csat_4', title: '4 — Good' },
              { id: 'csat_3', title: '3 — Okay' },
              { id: 'csat_2', title: '2 — Poor' },
              { id: 'csat_1', title: '1 — Very Poor' },
            ],
          },
        ],
      });
      messageId = res.messageId;
    } catch {
      // Fallback to plain text prompt so the customer can reply with 1–5.
      contentType = 'text';
      const res = await sendTextMessage({
        phoneNumberId: ctx.phoneNumberId,
        accessToken: ctx.accessToken,
        to: ctx.to,
        text: promptText,
      });
      messageId = res.messageId;
    }

    const nowIso = new Date().toISOString();
    await Promise.all([
      params.db
        .from('conversations')
        .update({ csat_requested_at: nowIso })
        .eq('id', params.conversationId),
      params.db.from('messages').insert({
        conversation_id: params.conversationId,
        whatsapp_config_id: ctx.configId,
        sender_type: 'bot',
        content_type: contentType,
        content_text: promptText,
        message_id: messageId,
        status: 'sent',
      }),
    ]);

    return { sent: true };
  } catch (err) {
    console.warn('[csat] survey send failed:', err instanceof Error ? err.message : err);
    return { sent: false, reason: err instanceof Error ? err.message : 'send_failed' };
  }
}

/**
 * Detect SLA breaches across open/pending conversations, mark `sla_breached`,
 * and create one `sla_breach` notification per breach (for assignee, or
 * owners/admins if unassigned).
 */
export async function scanAndNotifySlaBreaches(
  db: SupabaseClient,
  now: Date = new Date(),
): Promise<number> {
  const nowIso = now.toISOString();
  const { data: overdue, error } = await db
    .from('conversations')
    .select('id, account_id, contact_id, assigned_agent_id, sla_due_at')
    .neq('status', 'closed')
    .is('first_agent_reply_at', null)
    .is('sla_breach_notified_at', null)
    .eq('sla_breached', false)
    .lte('sla_due_at', nowIso)
    .limit(100);

  if (error || !overdue || overdue.length === 0) return 0;

  let breachedCount = 0;

  for (const conv of overdue) {
    const { data: claimed } = await db
      .from('conversations')
      .update({
        sla_breached: true,
        sla_breach_notified_at: nowIso,
      })
      .eq('id', conv.id)
      .eq('sla_breached', false)
      .select('id');

    if (!claimed || claimed.length === 0) continue;
    breachedCount++;

    // Determine recipients: assignee if set, else account owners/admins.
    let recipientIds: string[] = [];
    if (conv.assigned_agent_id) {
      recipientIds = [conv.assigned_agent_id as string];
    } else {
      const { data: managers } = await db
        .from('profiles')
        .select('user_id')
        .eq('account_id', conv.account_id)
        .in('account_role', ['owner', 'admin']);
      recipientIds = (managers ?? []).map((m) => m.user_id as string);
    }

    if (recipientIds.length === 0) continue;

    const { data: contact } = await db
      .from('contacts')
      .select('name, phone')
      .eq('id', conv.contact_id)
      .maybeSingle();
    const label = contact?.name || contact?.phone || 'a contact';

    const rows = recipientIds.map((userId) => ({
      account_id: conv.account_id,
      user_id: userId,
      type: 'sla_breach',
      conversation_id: conv.id,
      contact_id: conv.contact_id,
      actor_user_id: null,
      title: 'SLA response time breached',
      body: `Conversation with ${label} exceeded its first-response SLA.`,
    }));

    const { error: notifErr } = await db.from('notifications').insert(rows);
    if (notifErr) {
      console.warn('[sla] notification insert failed:', notifErr.message);
    }
  }

  return breachedCount;
}
