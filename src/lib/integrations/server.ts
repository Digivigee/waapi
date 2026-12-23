import type { SupabaseClient } from '@supabase/supabase-js';
import { decrypt, encrypt } from '@/lib/whatsapp/encryption';
import { resolveConversationByPhone } from '@/lib/whatsapp/resolve-conversation';
import { sendMessageToConversation } from '@/lib/whatsapp/send-message';
import {
  formatGoogleReviewMessage,
  isIntegrationReady,
  type IntegrationProvider,
} from './phase8';

export interface DecryptedIntegration {
  id: string;
  accountId: string;
  provider: IntegrationProvider;
  isEnabled: boolean;
  config: Record<string, unknown>;
  credentials: Record<string, string>;
}

export async function getAccountIntegration(
  db: SupabaseClient,
  accountId: string,
  provider: IntegrationProvider,
): Promise<DecryptedIntegration | null> {
  const { data } = await db
    .from('account_integrations')
    .select('*')
    .eq('account_id', accountId)
    .eq('provider', provider)
    .maybeSingle();

  if (!data) return null;

  let credentials: Record<string, string> = {};
  if (data.credentials_encrypted) {
    try {
      const json = decrypt(data.credentials_encrypted as string);
      const parsed = JSON.parse(json);
      if (parsed && typeof parsed === 'object') {
        credentials = parsed as Record<string, string>;
      }
    } catch {
      credentials = {};
    }
  }

  return {
    id: data.id as string,
    accountId: data.account_id as string,
    provider: data.provider as IntegrationProvider,
    isEnabled: Boolean(data.is_enabled),
    config: (data.config as Record<string, unknown>) ?? {},
    credentials,
  };
}

export function encryptCredentials(creds: Record<string, string>): string {
  return encrypt(JSON.stringify(creds));
}

export function isConfiguredSummary(row: {
  is_enabled?: boolean | null;
  credentials_encrypted?: string | null;
  config?: Record<string, unknown> | null;
}): { isEnabled: boolean; hasCredentials: boolean; config: Record<string, unknown> } {
  return {
    isEnabled: Boolean(row.is_enabled),
    hasCredentials: Boolean(row.credentials_encrypted),
    config: (row.config as Record<string, unknown>) ?? {},
  };
}

/**
 * Send a Google Review link to a conversation using the account's configured
 * `google_reviews` integration. Returns gracefully if not configured.
 */
export async function sendGoogleReviewRequest(params: {
  db: SupabaseClient;
  accountId: string;
  conversationId: string;
  whatsappConfigId?: string | null;
  senderId?: string | null;
  customUrl?: string | null;
}): Promise<{ sent: boolean; reason?: string }> {
  const integration = await getAccountIntegration(params.db, params.accountId, 'google_reviews');
  const reviewUrl =
    params.customUrl?.trim() ||
    (typeof integration?.config?.review_url === 'string' ? integration.config.review_url.trim() : '');

  if (!reviewUrl) {
    return { sent: false, reason: 'Google Review URL is not configured in Integrations' };
  }

  const businessName =
    typeof integration?.config?.business_name === 'string'
      ? integration.config.business_name
      : null;

  await sendMessageToConversation(params.db, params.accountId, {
    conversationId: params.conversationId,
    whatsappConfigId: params.whatsappConfigId ?? null,
    messageType: 'text',
    contentText: formatGoogleReviewMessage({ businessName, reviewUrl }),
    senderId: params.senderId ?? null,
  });

  return { sent: true };
}

/**
 * Optional Google Calendar REST sync (no heavy SDK). No-ops cleanly if unconfigured.
 */
export async function syncAppointmentToGoogleCalendar(params: {
  db: SupabaseClient;
  accountId: string;
  action: 'create' | 'update' | 'delete';
  appointment: {
    id: string;
    title: string;
    notes?: string | null;
    start_at: string;
    end_at: string;
    google_event_id?: string | null;
  };
}): Promise<string | null> {
  try {
    const gcal = await getAccountIntegration(params.db, params.accountId, 'google_calendar');
    if (!gcal || !isIntegrationReady({ is_enabled: gcal.isEnabled, credentials_encrypted: gcal.credentials.access_token ? 'ok' : null }, { requireCredentials: true })) {
      return params.appointment.google_event_id ?? null;
    }

    const calendarId = encodeURIComponent(
      typeof gcal.config.calendar_id === 'string' && gcal.config.calendar_id.trim()
        ? gcal.config.calendar_id.trim()
        : 'primary',
    );
    const token = gcal.credentials.access_token;
    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    const eventBody = {
      summary: params.appointment.title,
      description: params.appointment.notes ?? '',
      start: { dateTime: params.appointment.start_at },
      end: { dateTime: params.appointment.end_at },
    };

    if (params.action === 'delete' && params.appointment.google_event_id) {
      await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(params.appointment.google_event_id)}`,
        { method: 'DELETE', headers },
      );
      return null;
    }

    if (params.action === 'update' && params.appointment.google_event_id) {
      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(params.appointment.google_event_id)}`,
        { method: 'PATCH', headers, body: JSON.stringify(eventBody) },
      );
      if (res.ok) return params.appointment.google_event_id;
    }

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`,
      { method: 'POST', headers, body: JSON.stringify(eventBody) },
    );
    if (!res.ok) return params.appointment.google_event_id ?? null;
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return json.id ?? null;
  } catch (err) {
    console.warn('[google_calendar] sync skipped:', err instanceof Error ? err.message : err);
    return params.appointment.google_event_id ?? null;
  }
}

/**
 * Send WhatsApp reminders for upcoming appointments (within the next 60 minutes)
 * where `reminder_sent_at IS NULL`.
 */
export async function sendDueAppointmentReminders(
  db: SupabaseClient,
  now: Date = new Date(),
): Promise<{ sent: number; failed: number }> {
  const nowIso = now.toISOString();
  const soonIso = new Date(now.getTime() + 60 * 60_000).toISOString();

  const { data: due } = await db
    .from('appointments')
    .select('*, contact:contacts(id, phone, name)')
    .in('status', ['scheduled', 'confirmed'])
    .is('reminder_sent_at', null)
    .gte('start_at', nowIso)
    .lte('start_at', soonIso)
    .limit(50);

  if (!due || due.length === 0) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;

  for (const appt of due) {
    const { data: claimed } = await db
      .from('appointments')
      .update({ reminder_sent_at: nowIso })
      .eq('id', appt.id)
      .is('reminder_sent_at', null)
      .select('id');
    if (!claimed || claimed.length === 0) continue;

    try {
      const contact = Array.isArray(appt.contact) ? appt.contact[0] : appt.contact;
      let conversationId = (appt.conversation_id as string | null) ?? null;
      let configId = (appt.whatsapp_config_id as string | null) ?? null;

      if (!conversationId && (contact as { phone?: string | null } | null)?.phone) {
        const phone = (contact as { phone: string }).phone;
        const resolved = await resolveConversationByPhone(
          db,
          appt.account_id as string,
          phone.startsWith('+') ? phone : `+${phone.replace(/\D/g, '')}`,
          (contact as { name?: string | null } | null)?.name ?? null,
          configId,
        );
        conversationId = resolved.conversationId;
        configId = resolved.whatsappConfigId;
      }

      if (!conversationId) {
        failed++;
        continue;
      }

      const when = new Date(appt.start_at as string).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      await sendMessageToConversation(db, appt.account_id as string, {
        conversationId,
        whatsappConfigId: configId,
        messageType: 'text',
        contentText: `⏰ Reminder: Your appointment "${appt.title}" is scheduled for ${when}. Reply here if you need to reschedule!`,
      });
      sent++;
    } catch {
      failed++;
    }
  }

  return { sent, failed };
}

/**
 * Send an outbound Instagram DM or Facebook Messenger reply via Meta Graph API.
 */
export async function sendOmnichannelReply(params: {
  db: SupabaseClient;
  accountId: string;
  channel: 'instagram' | 'messenger';
  pageId: string;
  recipientId: string;
  text: string;
}): Promise<{ messageId: string | null }> {
  const integration = await getAccountIntegration(params.db, params.accountId, params.channel);
  const accessToken = integration?.credentials?.page_access_token ?? '';
  if (!integration?.isEnabled || !accessToken) {
    throw new Error(`${params.channel} integration is not configured or missing page access token`);
  }

  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(params.pageId)}/messages`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        recipient: { id: params.recipientId },
        messaging_type: 'RESPONSE',
        message: { text: params.text },
      }),
    },
  );

  const json = (await res.json().catch(() => ({}))) as {
    message_id?: string;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(json.error?.message || `Meta ${params.channel} send error (${res.status})`);
  }

  return { messageId: json.message_id ?? null };
}
