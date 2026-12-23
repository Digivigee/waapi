import type { Conversation } from '@/types';

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type WeekdayKey = (typeof WEEKDAYS)[number];

export interface DaySchedule {
  enabled: boolean;
  start: string; // "HH:MM" 24-hour
  end: string;   // "HH:MM" 24-hour
}

export type BusinessHoursSchedule = Record<WeekdayKey, DaySchedule>;

export interface InboxSettings {
  id?: string;
  account_id: string;
  whatsapp_config_id: string | null;
  round_robin_enabled: boolean;
  round_robin_last_user_id: string | null;
  sla_enabled: boolean;
  sla_first_response_minutes: number;
  business_hours_enabled: boolean;
  business_hours_timezone: string;
  business_hours_schedule: BusinessHoursSchedule;
  ooo_message: string | null;
  ooo_cooldown_hours: number;
  csat_enabled: boolean;
  csat_prompt_text: string;
  updated_at?: string;
}

export const DEFAULT_BUSINESS_HOURS_SCHEDULE: BusinessHoursSchedule = {
  mon: { enabled: true, start: '09:00', end: '19:00' },
  tue: { enabled: true, start: '09:00', end: '19:00' },
  wed: { enabled: true, start: '09:00', end: '19:00' },
  thu: { enabled: true, start: '09:00', end: '19:00' },
  fri: { enabled: true, start: '09:00', end: '19:00' },
  sat: { enabled: false, start: '09:00', end: '14:00' },
  sun: { enabled: false, start: '09:00', end: '14:00' },
};

export const DEFAULT_CSAT_PROMPT =
  'Thanks for chatting with us! How would you rate your experience? Reply with a number from 1 (poor) to 5 (excellent).';

export const DEFAULT_OOO_MESSAGE =
  'Thanks for your message! Our team is currently offline. We will get back to you as soon as we are back.';

export function defaultInboxSettings(
  accountId: string,
  whatsappConfigId: string | null = null,
): InboxSettings {
  return {
    account_id: accountId,
    whatsapp_config_id: whatsappConfigId,
    round_robin_enabled: false,
    round_robin_last_user_id: null,
    sla_enabled: false,
    sla_first_response_minutes: 15,
    business_hours_enabled: false,
    business_hours_timezone: 'Asia/Kolkata',
    business_hours_schedule: { ...DEFAULT_BUSINESS_HOURS_SCHEDULE },
    ooo_message: DEFAULT_OOO_MESSAGE,
    ooo_cooldown_hours: 12,
    csat_enabled: false,
    csat_prompt_text: DEFAULT_CSAT_PROMPT,
  };
}

export type ScheduledMessageStatus = 'pending' | 'sent' | 'failed' | 'cancelled';

export interface ScheduledMessage {
  id: string;
  account_id: string;
  conversation_id: string;
  whatsapp_config_id: string | null;
  created_by: string | null;
  message_type: 'text' | 'template';
  body: string | null;
  template_name: string | null;
  template_language: string | null;
  template_params: string[] | null;
  scheduled_for: string;
  status: ScheduledMessageStatus;
  error_message: string | null;
  sent_at: string | null;
  created_at: string;
}

// ============================================================
// 1. Business Hours & OOO Evaluation
// ============================================================

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeToMinutes(hhmm: string): number | null {
  const m = HHMM_RE.exec(hhmm.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

const SHORT_DAY_TO_KEY: Record<string, WeekdayKey> = {
  mon: 'mon',
  tue: 'tue',
  wed: 'wed',
  thu: 'thu',
  fri: 'fri',
  sat: 'sat',
  sun: 'sun',
};

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isWithinBusinessHours(
  schedule: Partial<BusinessHoursSchedule> | null | undefined,
  timezone: string,
  now: Date = new Date(),
): boolean {
  if (!schedule) return true;
  const tz = isValidTimeZone(timezone) ? timezone : 'Asia/Kolkata';

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const weekdayPart = parts.find((p) => p.type === 'weekday')?.value.toLowerCase().slice(0, 3) ?? '';
  const dayKey = SHORT_DAY_TO_KEY[weekdayPart];
  if (!dayKey) return false;

  const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const currentMinutes = hour * 60 + minute;

  const day = schedule[dayKey];
  if (!day || !day.enabled) return false;

  const start = parseTimeToMinutes(day.start);
  const end = parseTimeToMinutes(day.end);
  if (start === null || end === null) return false;

  if (end > start) {
    return currentMinutes >= start && currentMinutes < end;
  }
  if (end < start) {
    // Overnight shift (e.g. 22:00 -> 06:00)
    return currentMinutes >= start || currentMinutes < end;
  }
  return false;
}

export function isOooCooldownExpired(
  lastOooSentAt: string | null | undefined,
  cooldownHours: number,
  now: Date = new Date(),
): boolean {
  if (!lastOooSentAt) return true;
  const lastMs = new Date(lastOooSentAt).getTime();
  if (!Number.isFinite(lastMs)) return true;
  const hours = Math.max(0, cooldownHours);
  return now.getTime() - lastMs >= hours * 60 * 60 * 1000;
}

// ============================================================
// 2. Round-Robin Agent Selection
// ============================================================

export interface RoundRobinCandidate {
  user_id: string;
  role: string;
  created_at?: string;
}

export function pickNextRoundRobinAgent(params: {
  candidates: RoundRobinCandidate[];
  onlineUserIds?: Set<string> | string[];
  lastAssignedUserId?: string | null;
}): string | null {
  // Only non-viewer roles can own conversations
  const eligible = params.candidates
    .filter((c) => c.role !== 'viewer')
    .sort((a, b) => {
      const ca = a.created_at ?? '';
      const cb = b.created_at ?? '';
      if (ca !== cb) return ca.localeCompare(cb);
      return a.user_id.localeCompare(b.user_id);
    });

  if (eligible.length === 0) return null;

  const onlineSet =
    params.onlineUserIds instanceof Set
      ? params.onlineUserIds
      : new Set(params.onlineUserIds ?? []);

  const onlineEligible =
    onlineSet.size > 0
      ? eligible.filter((c) => onlineSet.has(c.user_id))
      : [];

  // Prefer online agents; fall back to all eligible agents if nobody is online.
  const pool = onlineEligible.length > 0 ? onlineEligible : eligible;
  if (pool.length === 1) return pool[0].user_id;

  const lastId = params.lastAssignedUserId;
  if (!lastId) return pool[0].user_id;

  const idx = pool.findIndex((c) => c.user_id === lastId);
  if (idx === -1) return pool[0].user_id;
  return pool[(idx + 1) % pool.length].user_id;
}

// ============================================================
// 3. CSAT Reply Parsing
// ============================================================

export function parseCsatReply(params: {
  text?: string | null;
  interactiveReplyId?: string | null;
}): number | null {
  const replyId = params.interactiveReplyId?.trim().toLowerCase() ?? '';
  const idMatch = /^csat_([1-5])$/.exec(replyId);
  if (idMatch) {
    return Number(idMatch[1]);
  }

  const raw = params.text?.trim().toLowerCase() ?? '';
  if (!raw) return null;

  // Accept bare "1".."5", "5/5", "4 stars", "rating 3", "score: 5"
  const exact = /^([1-5])(?:\s*\/\s*5|\s*stars?)?$/.exec(raw);
  if (exact) return Number(exact[1]);

  const labeled = /^(?:rating|score|csat)\s*[:=-]?\s*([1-5])(?:\s*\/\s*5)?$/.exec(raw);
  if (labeled) return Number(labeled[1]);

  return null;
}

// ============================================================
// 4. @Mention Parsing & Matching
// ============================================================

export interface MentionableMember {
  user_id: string;
  full_name: string | null;
  email: string | null;
}

const MENTION_TOKEN_RE = /@([a-zA-Z0-9._+-]+(?:@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})?)/g;

export function parseMentionTokens(text: string): string[] {
  const tokens: string[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  MENTION_TOKEN_RE.lastIndex = 0;
  while ((match = MENTION_TOKEN_RE.exec(text)) !== null) {
    const raw = match[1].replace(/[.,;:!?)]+$/, '').toLowerCase();
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    tokens.push(raw);
  }
  return tokens;
}

export function memberMentionHandle(member: MentionableMember): string {
  const name = (member.full_name ?? '').trim();
  if (name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
  }
  const email = (member.email ?? '').trim().toLowerCase();
  if (email.includes('@')) return email.split('@')[0];
  return member.user_id.slice(0, 8);
}

export function resolveMentionedMembers(
  text: string,
  members: MentionableMember[],
  authorUserId?: string | null,
): MentionableMember[] {
  const tokens = parseMentionTokens(text);
  if (tokens.length === 0) return [];
  const tokenSet = new Set(tokens);
  const matched: MentionableMember[] = [];
  const seen = new Set<string>();

  for (const member of members) {
    if (authorUserId && member.user_id === authorUserId) continue;
    if (seen.has(member.user_id)) continue;

    const email = (member.email ?? '').trim().toLowerCase();
    const emailLocal = email.includes('@') ? email.split('@')[0] : '';
    const fullName = (member.full_name ?? '').trim().toLowerCase();
    const firstName = fullName.split(/\s+/)[0] ?? '';
    const handle = memberMentionHandle(member);
    const compactName = fullName.replace(/[^a-z0-9]+/g, '');

    const candidates = [email, emailLocal, handle, firstName, compactName].filter(Boolean);
    if (candidates.some((c) => tokenSet.has(c))) {
      seen.add(member.user_id);
      matched.push(member);
    }
  }

  return matched;
}

// ============================================================
// 5. Scheduled Message Validation
// ============================================================

export interface ScheduledMessageInput {
  conversation_id?: unknown;
  whatsapp_config_id?: unknown;
  message_type?: unknown;
  body?: unknown;
  template_name?: unknown;
  template_language?: unknown;
  template_params?: unknown;
  scheduled_for?: unknown;
}

export interface ValidatedScheduledMessage {
  conversation_id: string;
  whatsapp_config_id: string | null;
  message_type: 'text' | 'template';
  body: string | null;
  template_name: string | null;
  template_language: string | null;
  template_params: string[];
  scheduled_for: string;
}

const MAX_SCHEDULE_DAYS = 90;

export function validateScheduledMessageInput(
  input: ScheduledMessageInput,
  now: Date = new Date(),
): { ok: true; value: ValidatedScheduledMessage } | { ok: false; error: string } {
  const conversationId =
    typeof input.conversation_id === 'string' ? input.conversation_id.trim() : '';
  if (!conversationId) {
    return { ok: false, error: 'conversation_id is required' };
  }

  const messageType =
    input.message_type === 'template' ? 'template' : input.message_type === 'text' || input.message_type === undefined ? 'text' : null;
  if (!messageType) {
    return { ok: false, error: "message_type must be 'text' or 'template'" };
  }

  const body = typeof input.body === 'string' ? input.body.trim() : '';
  const templateName =
    typeof input.template_name === 'string' ? input.template_name.trim() : '';
  const templateLanguage =
    typeof input.template_language === 'string' ? input.template_language.trim() : null;
  const templateParams = Array.isArray(input.template_params)
    ? input.template_params.map((p) => String(p))
    : [];

  if (messageType === 'text' && !body) {
    return { ok: false, error: 'Message body is required for text scheduled messages' };
  }
  if (messageType === 'template' && !templateName) {
    return { ok: false, error: 'template_name is required for template scheduled messages' };
  }

  const scheduledRaw =
    typeof input.scheduled_for === 'string' ? input.scheduled_for.trim() : '';
  if (!scheduledRaw) {
    return { ok: false, error: 'scheduled_for timestamp is required' };
  }
  const scheduledDate = new Date(scheduledRaw);
  if (Number.isNaN(scheduledDate.getTime())) {
    return { ok: false, error: 'scheduled_for must be a valid ISO date/time' };
  }
  if (scheduledDate.getTime() <= now.getTime()) {
    return { ok: false, error: 'scheduled_for must be in the future' };
  }
  if (scheduledDate.getTime() > now.getTime() + MAX_SCHEDULE_DAYS * 24 * 60 * 60 * 1000) {
    return { ok: false, error: `scheduled_for must be within ${MAX_SCHEDULE_DAYS} days` };
  }

  const whatsappConfigId =
    typeof input.whatsapp_config_id === 'string' && input.whatsapp_config_id.trim()
      ? input.whatsapp_config_id.trim()
      : null;

  return {
    ok: true,
    value: {
      conversation_id: conversationId,
      whatsapp_config_id: whatsappConfigId,
      message_type: messageType,
      body: messageType === 'text' ? body : body || null,
      template_name: messageType === 'template' ? templateName : null,
      template_language: messageType === 'template' ? (templateLanguage || 'en_US') : null,
      template_params: messageType === 'template' ? templateParams : [],
      scheduled_for: scheduledDate.toISOString(),
    },
  };
}

// ============================================================
// 6. SLA Badge Computation
// ============================================================

export interface SlaState {
  status: 'none' | 'ok' | 'warning' | 'breached';
  remainingMs: number | null;
  label: string | null;
}

export function formatShortDuration(ms: number): string {
  const abs = Math.abs(ms);
  const mins = Math.ceil(abs / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

export function isSlaOverdue(c: Conversation, nowMs: number = Date.now()): boolean {
  if (c.status === 'closed') return false;
  if (c.first_agent_reply_at) return false;
  if (c.sla_breached) return true;
  if (!c.sla_due_at) return false;
  const dueMs = new Date(c.sla_due_at).getTime();
  return Number.isFinite(dueMs) && dueMs <= nowMs;
}

export function computeSlaState(
  c: Conversation,
  nowMs: number = Date.now(),
): SlaState {
  if (c.status === 'closed' || c.first_agent_reply_at) {
    return { status: 'none', remainingMs: null, label: null };
  }
  if (!c.sla_due_at && !c.sla_breached) {
    return { status: 'none', remainingMs: null, label: null };
  }
  const dueMs = c.sla_due_at ? new Date(c.sla_due_at).getTime() : NaN;
  const remainingMs = Number.isFinite(dueMs) ? dueMs - nowMs : null;

  if (c.sla_breached || (remainingMs !== null && remainingMs <= 0)) {
    const label =
      remainingMs !== null && remainingMs < 0
        ? `SLA -${formatShortDuration(remainingMs)}`
        : 'SLA Overdue';
    return { status: 'breached', remainingMs, label };
  }

  if (remainingMs !== null && remainingMs <= 5 * 60_000) {
    return { status: 'warning', remainingMs, label: `SLA ${formatShortDuration(remainingMs)}` };
  }

  return {
    status: 'ok',
    remainingMs,
    label: remainingMs !== null ? `SLA ${formatShortDuration(remainingMs)}` : null,
  };
}
