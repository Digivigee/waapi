import type { SupabaseClient } from '@supabase/supabase-js';
import { decrypt } from '@/lib/whatsapp/encryption';
import { sendTemplateMessage } from '@/lib/whatsapp/meta-api';
import { resolveWhatsAppConfig } from '@/lib/whatsapp/resolve-config';
import { resolveConversationByPhone } from '@/lib/whatsapp/resolve-conversation';
import { sendMessageToConversation } from '@/lib/whatsapp/send-message';
import { resolveTemplateRow } from '@/lib/whatsapp/template-body';
import {
  isRecipientNotAllowedError,
  isValidE164,
  phoneVariants,
  sanitizePhoneForMeta,
} from '@/lib/whatsapp/phone-utils';
import {
  computeNextDripSendAt,
  parseNfmReplyPayload,
  shouldStopEnrollmentOnReply,
} from './powerups';

/**
 * Mark active drip enrollments for a contact as `stopped_reply` whenever the
 * campaign has `stop_on_reply = true`. Best-effort; never throws.
 */
export async function stopActiveDripsOnReply(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
): Promise<number> {
  try {
    const { data: enrollments } = await db
      .from('drip_enrollments')
      .select('id, status, campaign:drip_campaigns(id, stop_on_reply)')
      .eq('account_id', accountId)
      .eq('contact_id', contactId)
      .eq('status', 'active');

    if (!enrollments || enrollments.length === 0) return 0;

    const nowIso = new Date().toISOString();
    let stopped = 0;

    for (const row of enrollments) {
      const camp = Array.isArray(row.campaign) ? row.campaign[0] : row.campaign;
      const stopOnReply = (camp as { stop_on_reply?: boolean } | null)?.stop_on_reply !== false;
      if (
        !shouldStopEnrollmentOnReply({
          enrollmentStatus: String(row.status ?? ''),
          stopOnReply,
        })
      ) {
        continue;
      }

      const { data: updated } = await db
        .from('drip_enrollments')
        .update({ status: 'stopped_reply', completed_at: nowIso, next_send_at: null })
        .eq('id', row.id)
        .eq('status', 'active')
        .select('id');

      if (updated && updated.length > 0) stopped++;
    }

    return stopped;
  } catch (err) {
    console.warn('[drips] stopActiveDripsOnReply failed:', err instanceof Error ? err.message : err);
    return 0;
  }
}

/**
 * Drain due `drip_enrollments` (`status = 'active'` and `next_send_at <= now`).
 * Sends the next pending step via the enrollment's `whatsapp_config_id` and
 * advances `current_step_order` / `next_send_at` (or marks `completed`).
 */
export async function processDueDripEnrollments(
  db: SupabaseClient,
  now: Date = new Date(),
): Promise<{ processed: number; sent: number; failed: number; completed: number }> {
  const nowIso = now.toISOString();
  const { data: due, error } = await db
    .from('drip_enrollments')
    .select(
      'id, account_id, campaign_id, contact_id, whatsapp_config_id, current_step_order, campaign:drip_campaigns(id, status, whatsapp_config_id, created_by), contact:contacts(id, phone, name)',
    )
    .eq('status', 'active')
    .lte('next_send_at', nowIso)
    .order('next_send_at', { ascending: true })
    .limit(50);

  if (error || !due || due.length === 0) {
    return { processed: 0, sent: 0, failed: 0, completed: 0 };
  }

  let sent = 0;
  let failed = 0;
  let completed = 0;

  for (const enrollment of due) {
    const camp = Array.isArray(enrollment.campaign) ? enrollment.campaign[0] : enrollment.campaign;
    const contact = Array.isArray(enrollment.contact) ? enrollment.contact[0] : enrollment.contact;

    // Skip paused/draft campaigns without cancelling enrollment
    if (!camp || (camp as { status?: string }).status !== 'active') continue;

    // Claim slot by pushing next_send_at forward briefly to avoid concurrent double-sends
    const claimUntil = new Date(now.getTime() + 5 * 60_000).toISOString();
    const { data: claimed } = await db
      .from('drip_enrollments')
      .update({ next_send_at: claimUntil })
      .eq('id', enrollment.id)
      .eq('status', 'active')
      .lte('next_send_at', nowIso)
      .select('id');

    if (!claimed || claimed.length === 0) continue;

    const { data: steps } = await db
      .from('drip_steps')
      .select('*')
      .eq('campaign_id', enrollment.campaign_id)
      .order('step_order', { ascending: true });

    const ordered = (steps ?? []) as Array<{
      step_order: number;
      delay_minutes: number;
      message_type: 'template' | 'text';
      template_name: string | null;
      template_language: string | null;
      template_params: string[] | null;
      body: string | null;
    }>;

    const step = ordered.find((s) => s.step_order > (enrollment.current_step_order as number));
    if (!step) {
      await db
        .from('drip_enrollments')
        .update({ status: 'completed', completed_at: nowIso, next_send_at: null })
        .eq('id', enrollment.id);
      completed++;
      continue;
    }

    const configId =
      (enrollment.whatsapp_config_id as string | null) ??
      ((camp as { whatsapp_config_id?: string | null }).whatsapp_config_id ?? null);
    const phone = (contact as { phone?: string | null } | null)?.phone ?? null;

    if (!phone) {
      await db
        .from('drip_enrollments')
        .update({
          status: 'failed',
          last_error: 'Contact has no phone number',
          next_send_at: null,
        })
        .eq('id', enrollment.id);
      failed++;
      continue;
    }

    try {
      const e164 = phone.startsWith('+') ? phone : `+${phone.replace(/\D/g, '')}`;
      const conv = await resolveConversationByPhone(
        db,
        enrollment.account_id as string,
        e164,
        (contact as { name?: string | null } | null)?.name ?? null,
        configId,
      );

      await sendMessageToConversation(db, enrollment.account_id as string, {
        conversationId: conv.conversationId,
        whatsappConfigId: conv.whatsappConfigId,
        messageType: step.message_type === 'text' ? 'text' : 'template',
        contentText: step.message_type === 'text' ? (step.body ?? '') : undefined,
        templateName: step.message_type === 'template' ? (step.template_name ?? undefined) : undefined,
        templateLanguage: step.template_language ?? 'en_US',
        templateParams: Array.isArray(step.template_params)
          ? step.template_params.map(String)
          : undefined,
        senderId: (camp as { created_by?: string | null }).created_by ?? null,
      });

      const nextInfo = computeNextDripSendAt(ordered, step.step_order, now);
      if (nextInfo) {
        await db
          .from('drip_enrollments')
          .update({
            current_step_order: step.step_order,
            next_send_at: nextInfo.nextSendAt,
            last_error: null,
          })
          .eq('id', enrollment.id);
      } else {
        await db
          .from('drip_enrollments')
          .update({
            current_step_order: step.step_order,
            status: 'completed',
            completed_at: nowIso,
            next_send_at: null,
            last_error: null,
          })
          .eq('id', enrollment.id);
        completed++;
      }
      sent++;
    } catch (err) {
      failed++;
      await db
        .from('drip_enrollments')
        .update({
          status: 'failed',
          last_error: (err instanceof Error ? err.message : 'Failed to send drip step').slice(0, 500),
          next_send_at: null,
        })
        .eq('id', enrollment.id);
    }
  }

  return { processed: sent + failed, sent, failed, completed };
}

/**
 * Drain due `scheduled` broadcasts (`status = 'scheduled' AND scheduled_for <= now`),
 * honoring `whatsapp_config_id` and A/B testing variants `A` / `B`.
 */
export async function processDueScheduledBroadcasts(
  db: SupabaseClient,
  now: Date = new Date(),
): Promise<{ broadcastsProcessed: number; sent: number; failed: number }> {
  const nowIso = now.toISOString();
  const { data: dueBroadcasts, error } = await db
    .from('broadcasts')
    .select('*')
    .eq('status', 'scheduled')
    .lte('scheduled_for', nowIso)
    .order('scheduled_for', { ascending: true })
    .limit(10);

  if (error || !dueBroadcasts || dueBroadcasts.length === 0) {
    return { broadcastsProcessed: 0, sent: 0, failed: 0 };
  }

  let broadcastsProcessed = 0;
  let totalSent = 0;
  let totalFailed = 0;

  for (const bc of dueBroadcasts) {
    const { data: claimed } = await db
      .from('broadcasts')
      .update({ status: 'sending', updated_at: nowIso })
      .eq('id', bc.id)
      .eq('status', 'scheduled')
      .select('id');

    if (!claimed || claimed.length === 0) continue;
    broadcastsProcessed++;

    const config = await resolveWhatsAppConfig(db, bc.account_id as string, {
      configId: (bc.whatsapp_config_id as string | null) ?? null,
      requireActive: !bc.whatsapp_config_id,
    });

    if (!config || !config.access_token || !config.phone_number_id) {
      await db
        .from('broadcasts')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', bc.id);
      continue;
    }

    const accessToken = decrypt(config.access_token);
    const tplA = await resolveTemplateRow(
      db,
      bc.account_id as string,
      bc.template_name as string,
      (bc.template_language as string | null) ?? 'en_US',
      config.id,
    );
    const tplB =
      bc.ab_test_enabled && bc.variant_b_template_name
        ? await resolveTemplateRow(
            db,
            bc.account_id as string,
            bc.variant_b_template_name as string,
            (bc.variant_b_template_language as string | null) ?? 'en_US',
            config.id,
          )
        : null;

    const { data: recipients } = await db
      .from('broadcast_recipients')
      .select('id, ab_variant, template_params, contact:contacts(phone)')
      .eq('broadcast_id', bc.id)
      .eq('status', 'pending')
      .limit(500);

    let bcSent = 0;
    let bcFailed = 0;

    for (const r of recipients ?? []) {
      const contact = Array.isArray(r.contact) ? r.contact[0] : r.contact;
      const rawPhone = (contact as { phone?: string | null } | null)?.phone ?? '';
      const sanitized = sanitizePhoneForMeta(rawPhone);

      if (!isValidE164(sanitized)) {
        bcFailed++;
        totalFailed++;
        await db
          .from('broadcast_recipients')
          .update({ status: 'failed', error_message: 'Invalid phone number format' })
          .eq('id', r.id);
        continue;
      }

      const useVariantB = r.ab_variant === 'B' && Boolean(bc.ab_test_enabled && bc.variant_b_template_name);
      const tplName = useVariantB ? (bc.variant_b_template_name as string) : (bc.template_name as string);
      const tplResolved = useVariantB && tplB ? tplB : tplA;
      const params = Array.isArray(r.template_params) ? r.template_params.map(String) : [];

      let messageId: string | null = null;
      let lastErr: string | null = null;
      for (const variant of phoneVariants(sanitized)) {
        try {
          const res = await sendTemplateMessage({
            phoneNumberId: config.phone_number_id,
            accessToken,
            to: variant,
            templateName: tplName,
            language: tplResolved.language,
            template: tplResolved.row ?? undefined,
            params,
          });
          messageId = res.messageId;
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : 'Send failed';
          if (!isRecipientNotAllowedError(lastErr)) break;
        }
      }

      if (messageId) {
        bcSent++;
        totalSent++;
        await db
          .from('broadcast_recipients')
          .update({
            status: 'sent',
            sent_at: new Date().toISOString(),
            whatsapp_message_id: messageId,
            error_message: null,
          })
          .eq('id', r.id);
      } else {
        bcFailed++;
        totalFailed++;
        await db
          .from('broadcast_recipients')
          .update({ status: 'failed', error_message: lastErr ?? 'Send failed' })
          .eq('id', r.id);
      }
    }

    await db
      .from('broadcasts')
      .update({
        status: bcSent === 0 && bcFailed > 0 ? 'failed' : 'sent',
        updated_at: new Date().toISOString(),
      })
      .eq('id', bc.id);
  }

  return { broadcastsProcessed, sent: totalSent, failed: totalFailed };
}

/**
 * Capture an inbound Meta WhatsApp Flow `interactive.nfm_reply` submission into
 * `meta_flow_submissions` and return a readable summary for `messages`.
 */
export async function captureMetaFlowSubmission(params: {
  db: SupabaseClient;
  accountId: string;
  whatsappConfigId: string | null;
  contactId: string;
  conversationId: string;
  messageId: string;
  nfmReply: { response_json?: string | Record<string, unknown>; body?: string; name?: string };
}): Promise<{ summaryText: string } | null> {
  const parsed = parseNfmReplyPayload(params.nfmReply);
  if (!parsed) return null;

  try {
    let flowId: string | null = null;
    if (parsed.metaFlowId) {
      const { data: flow } = await params.db
        .from('meta_whatsapp_flows')
        .select('id')
        .eq('account_id', params.accountId)
        .eq('meta_flow_id', parsed.metaFlowId)
        .maybeSingle();
      flowId = (flow?.id as string | null) ?? null;
    }

    await params.db.from('meta_flow_submissions').insert({
      account_id: params.accountId,
      whatsapp_config_id: params.whatsappConfigId,
      flow_id: flowId,
      meta_flow_id: parsed.metaFlowId,
      contact_id: params.contactId,
      conversation_id: params.conversationId,
      message_id: params.messageId,
      response_json: parsed.responseJson,
      submitted_at: new Date().toISOString(),
    });

    return { summaryText: parsed.summaryText };
  } catch (err) {
    console.warn('[meta-flows] submission capture failed:', err instanceof Error ? err.message : err);
    return { summaryText: parsed.summaryText };
  }
}
