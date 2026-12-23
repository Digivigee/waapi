// ============================================================
// Phase 8 pure helpers:
//   - Supported integration providers & readiness guard
//   - Razorpay HMAC-SHA256 webhook signature verification
//   - Inbound lead normalization (Google Sheets + Meta Lead Ads)
//   - Appointment slot overlap detection
//   - Meta Omnichannel (Instagram DM & Messenger) webhook parsing
// ============================================================

import { createHmac, timingSafeEqual } from 'node:crypto';

export const INTEGRATION_PROVIDERS = [
  'razorpay',
  'google_calendar',
  'google_sheets',
  'meta_lead_ads',
  'google_reviews',
  'instagram',
  'messenger',
] as const;

export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export function isValidProvider(raw: string): raw is IntegrationProvider {
  return (INTEGRATION_PROVIDERS as readonly string[]).includes(raw);
}

/**
 * Guard helper returning whether an integration row is enabled & usable.
 */
export function isIntegrationReady(
  row: { is_enabled?: boolean | null; credentials_encrypted?: string | null; config?: Record<string, unknown> | null } | null | undefined,
  options?: { requireCredentials?: boolean },
): boolean {
  if (!row || !row.is_enabled) return false;
  if (options?.requireCredentials && !row.credentials_encrypted) return false;
  return true;
}

// ------------------------------------------------------------
// 1. Razorpay HMAC-SHA256 Signature Verification
// ------------------------------------------------------------

export function verifyRazorpaySignature(params: {
  rawBody: string;
  signature: string | null | undefined;
  secret: string | null | undefined;
}): boolean {
  const sig = (params.signature ?? '').trim();
  const secret = (params.secret ?? '').trim();
  if (!sig || !secret) return false;

  const expected = createHmac('sha256', secret).update(params.rawBody).digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// ------------------------------------------------------------
// 2. Inbound Lead Normalization (Google Sheets / Meta Lead Ads)
// ------------------------------------------------------------

export interface NormalizedInboundLead {
  externalLeadId: string | null;
  name: string | null;
  phone: string;
  email: string | null;
  source: 'google_sheets' | 'meta_lead_ads';
  notes: string | null;
}

function cleanStr(v: unknown): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

export function normalizeInboundLeadPayload(
  provider: 'google_sheets' | 'meta_lead_ads',
  payload: Record<string, unknown> | null | undefined,
): NormalizedInboundLead | null {
  if (!payload || typeof payload !== 'object') return null;

  let externalLeadId =
    cleanStr(payload.external_lead_id) ??
    cleanStr(payload.leadgen_id) ??
    cleanStr(payload.id) ??
    null;
  let name =
    cleanStr(payload.name) ??
    cleanStr(payload.full_name) ??
    cleanStr(payload.first_name) ??
    null;
  let phone =
    cleanStr(payload.phone) ??
    cleanStr(payload.phone_number) ??
    cleanStr(payload.mobile) ??
    null;
  let email = cleanStr(payload.email);
  let notes = cleanStr(payload.notes) ?? cleanStr(payload.message) ?? null;

  // Handle Meta Lead Ads `field_data: [{ name, values: [...] }]` array shape
  if (Array.isArray(payload.field_data)) {
    for (const item of payload.field_data as Array<{ name?: string; values?: unknown[] }>) {
      const key = String(item?.name ?? '').toLowerCase();
      const val = cleanStr(Array.isArray(item?.values) ? item.values[0] : null);
      if (!val) continue;
      if (!name && (key === 'full_name' || key === 'name' || key === 'first_name')) name = val;
      if (!phone && (key === 'phone_number' || key === 'phone' || key === 'mobile')) phone = val;
      if (!email && key === 'email') email = val;
      if (!notes && (key === 'notes' || key === 'message' || key === 'comments')) notes = val;
    }
  }

  // Handle nested Meta webhook `entry[0].changes[0].value`
  if (!phone && Array.isArray(payload.entry)) {
    const entry = payload.entry[0] as { changes?: Array<{ value?: Record<string, unknown> }> } | undefined;
    const val = entry?.changes?.[0]?.value;
    if (val) {
      if (!externalLeadId) externalLeadId = cleanStr(val.leadgen_id);
      if (Array.isArray(val.field_data)) {
        for (const item of val.field_data as Array<{ name?: string; values?: unknown[] }>) {
          const key = String(item?.name ?? '').toLowerCase();
          const fval = cleanStr(Array.isArray(item?.values) ? item.values[0] : null);
          if (!fval) continue;
          if (!name && (key === 'full_name' || key === 'name')) name = fval;
          if (!phone && (key === 'phone_number' || key === 'phone')) phone = fval;
          if (!email && key === 'email') email = fval;
        }
      }
    }
  }

  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, '');
  if (!digits || digits.replace(/\D/g, '').length < 6) return null;

  return {
    externalLeadId,
    name,
    phone: digits.startsWith('+') ? digits : `+${digits}`,
    email,
    source: provider,
    notes,
  };
}

// ------------------------------------------------------------
// 3. Appointment Overlap Detection
// ------------------------------------------------------------

export interface AppointmentSlot {
  id?: string;
  start_at: string;
  end_at: string;
  status?: string | null;
  assigned_to?: string | null;
}

export function hasAppointmentOverlap(
  candidate: { start_at: string; end_at: string; assigned_to?: string | null; excludeId?: string },
  existing: AppointmentSlot[],
): boolean {
  const cStart = new Date(candidate.start_at).getTime();
  const cEnd = new Date(candidate.end_at).getTime();
  if (!Number.isFinite(cStart) || !Number.isFinite(cEnd) || cEnd <= cStart) {
    return false;
  }

  return existing.some((slot) => {
    if (candidate.excludeId && slot.id === candidate.excludeId) return false;
    if (slot.status === 'cancelled' || slot.status === 'no_show') return false;
    if (candidate.assigned_to && slot.assigned_to && slot.assigned_to !== candidate.assigned_to) {
      return false;
    }
    const sStart = new Date(slot.start_at).getTime();
    const sEnd = new Date(slot.end_at).getTime();
    if (!Number.isFinite(sStart) || !Number.isFinite(sEnd)) return false;
    return cStart < sEnd && cEnd > sStart;
  });
}

// ------------------------------------------------------------
// 4. Meta Omnichannel Webhook Parsing (Instagram / Messenger)
// ------------------------------------------------------------

export interface ParsedOmnichannelMessage {
  channel: 'instagram' | 'messenger';
  pageId: string;
  senderId: string;
  messageId: string;
  text: string;
  mediaUrl: string | null;
  timestampIso: string;
}

export function parseMetaOmnichannelEvents(
  payload: Record<string, unknown> | null | undefined,
): ParsedOmnichannelMessage[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = String(payload.object ?? '').toLowerCase();
  const channel: 'instagram' | 'messenger' = obj === 'instagram' ? 'instagram' : 'messenger';
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  const out: ParsedOmnichannelMessage[] = [];

  for (const rawEntry of entries as Array<Record<string, unknown>>) {
    const pageId = cleanStr(rawEntry?.id) ?? '';
    const messaging = Array.isArray(rawEntry?.messaging) ? rawEntry.messaging : [];
    for (const ev of messaging as Array<Record<string, unknown>>) {
      const msg = ev?.message as Record<string, unknown> | undefined;
      if (!msg || msg.is_echo) continue;
      const sender = ev?.sender as Record<string, unknown> | undefined;
      const senderId = cleanStr(sender?.id);
      const messageId = cleanStr(msg.mid);
      if (!senderId || !messageId) continue;

      const text = cleanStr(msg.text) ?? '[Attachment]';
      let mediaUrl: string | null = null;
      if (Array.isArray(msg.attachments)) {
        const first = msg.attachments[0] as { payload?: { url?: string } } | undefined;
        mediaUrl = cleanStr(first?.payload?.url);
      }
      const tsNum = Number(ev?.timestamp);
      const timestampIso = Number.isFinite(tsNum)
        ? new Date(tsNum > 1e12 ? tsNum : tsNum * 1000).toISOString()
        : new Date().toISOString();

      out.push({
        channel,
        pageId,
        senderId,
        messageId,
        text,
        mediaUrl,
        timestampIso,
      });
    }
  }

  return out;
}

// ------------------------------------------------------------
// Message helpers
// ------------------------------------------------------------

export function formatPaymentLinkMessage(params: {
  label: string;
  amount: number;
  currency?: string;
  url: string;
}): string {
  const sym = params.currency === 'USD' ? '$' : '₹';
  return `💳 *Payment Request — ${params.label}*\nAmount: ${sym}${params.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n\nPay securely via UPI / Card / NetBanking:\n${params.url}`;
}

export function formatGoogleReviewMessage(params: {
  businessName?: string | null;
  reviewUrl: string;
}): string {
  const brand = params.businessName?.trim() || 'us';
  return `⭐ Thank you for choosing ${brand}! We would love your quick feedback on Google:\n${params.reviewUrl}`;
}
