// ============================================================
// Phase 6 pure helpers:
//   - Widget slug generation & wa.me URL sanitization
//   - CTWA (Click-to-WhatsApp Ads) referral payload parsing
//   - CSV formula-injection escaping
//   - Agent performance leaderboard math
//   - CTWA ad ROI breakdown math
// ============================================================

export function slugifyWidgetName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || 'chat';
}

export function generateWidgetSlug(name: string, suffix?: string): string {
  const base = slugifyWidgetName(name);
  const rand = (suffix ?? Math.random().toString(36).slice(2, 7))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8);
  return rand ? `${base}-${rand}` : base;
}

export function sanitizeWaPhone(phone: string): string {
  return String(phone ?? '').replace(/\D+/g, '');
}

export function buildWaMeUrl(phone: string, prefilledMessage?: string | null): string {
  const digits = sanitizeWaPhone(phone);
  const base = `https://wa.me/${digits}`;
  const text = (prefilledMessage ?? '').trim();
  if (!text) return base;
  return `${base}?text=${encodeURIComponent(text)}`;
}

// ------------------------------------------------------------
// CTWA Referral Parsing
// ------------------------------------------------------------

export interface WhatsAppReferralPayload {
  source_url?: string;
  source_id?: string;
  source_type?: string;
  body?: string;
  headline?: string;
  ctwa_clid?: string;
  media_type?: string;
}

export interface ParsedCtwaReferral {
  leadSource: 'ctwa_ad';
  ctwaClid: string | null;
  adSourceId: string | null;
  adHeadline: string | null;
  adBody: string | null;
  adSourceUrl: string | null;
  adReferredAt: string;
}

export function parseCtwaReferral(
  referral: WhatsAppReferralPayload | null | undefined,
  now: Date = new Date(),
): ParsedCtwaReferral | null {
  if (!referral || typeof referral !== 'object') return null;
  const clean = (v: unknown): string | null => {
    if (typeof v !== 'string') return null;
    const trimmed = v.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const ctwaClid = clean(referral.ctwa_clid);
  const adSourceId = clean(referral.source_id);
  const adHeadline = clean(referral.headline);
  const adBody = clean(referral.body);
  const adSourceUrl = clean(referral.source_url);

  if (!ctwaClid && !adSourceId && !adHeadline && !adSourceUrl) {
    return null;
  }

  return {
    leadSource: 'ctwa_ad',
    ctwaClid,
    adSourceId,
    adHeadline,
    adBody,
    adSourceUrl,
    adReferredAt: now.toISOString(),
  };
}

// ------------------------------------------------------------
// CSV Formula-Injection Escaping
// ------------------------------------------------------------

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = typeof value === 'string' ? value : JSON.stringify(value);
  // Neutralize spreadsheet formula injection (Excel/Sheets/Calc)
  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function rowsToCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

// ------------------------------------------------------------
// Agent Performance Leaderboard Math
// ------------------------------------------------------------

export interface LeaderboardConversationInput {
  assigned_to?: string | null;
  status?: string | null;
  first_inbound_at?: string | null;
  first_agent_reply_at?: string | null;
  sla_breached?: boolean | null;
  csat_score?: number | null;
}

export interface LeaderboardDealInput {
  assigned_to?: string | null;
  owner_id?: string | null;
  status?: string | null;
  value?: number | string | null;
}

export interface LeaderboardMemberInput {
  user_id: string;
  full_name?: string | null;
  email?: string | null;
  role?: string | null;
}

export interface AgentLeaderboardRow {
  userId: string;
  name: string;
  email: string | null;
  role: string | null;
  chatsHandled: number;
  resolvedCount: number;
  avgFirstResponseMinutes: number | null;
  avgCsat: number | null;
  csatCount: number;
  slaBreaches: number;
  dealsWon: number;
  wonRevenue: number;
}

export function computeAgentLeaderboard(params: {
  members: LeaderboardMemberInput[];
  conversations: LeaderboardConversationInput[];
  deals: LeaderboardDealInput[];
}): AgentLeaderboardRow[] {
  const map = new Map<
    string,
    {
      row: AgentLeaderboardRow;
      frtSum: number;
      frtCount: number;
      csatSum: number;
    }
  >();

  const ensure = (userId: string) => {
    let entry = map.get(userId);
    if (!entry) {
      const m = params.members.find((item) => item.user_id === userId);
      entry = {
        row: {
          userId,
          name: m?.full_name?.trim() || m?.email?.trim() || 'Unknown Agent',
          email: m?.email ?? null,
          role: m?.role ?? null,
          chatsHandled: 0,
          resolvedCount: 0,
          avgFirstResponseMinutes: null,
          avgCsat: null,
          csatCount: 0,
          slaBreaches: 0,
          dealsWon: 0,
          wonRevenue: 0,
        },
        frtSum: 0,
        frtCount: 0,
        csatSum: 0,
      };
      map.set(userId, entry);
    }
    return entry;
  };

  for (const m of params.members) {
    ensure(m.user_id);
  }

  for (const c of params.conversations) {
    if (!c.assigned_to) continue;
    const entry = ensure(c.assigned_to);
    entry.row.chatsHandled++;
    if (c.status === 'closed' || c.status === 'resolved') {
      entry.row.resolvedCount++;
    }
    if (c.sla_breached) {
      entry.row.slaBreaches++;
    }
    if (typeof c.csat_score === 'number' && Number.isFinite(c.csat_score) && c.csat_score >= 1 && c.csat_score <= 5) {
      entry.csatSum += c.csat_score;
      entry.row.csatCount++;
    }
    if (c.first_inbound_at && c.first_agent_reply_at) {
      const start = new Date(c.first_inbound_at).getTime();
      const end = new Date(c.first_agent_reply_at).getTime();
      if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
        entry.frtSum += (end - start) / 60_000;
        entry.frtCount++;
      }
    }
  }

  for (const d of params.deals) {
    const owner = d.assigned_to || d.owner_id || null;
    if (!owner) continue;
    if (d.status !== 'won') continue;
    const entry = ensure(owner);
    entry.row.dealsWon++;
    const val = Number(d.value ?? 0);
    if (Number.isFinite(val)) {
      entry.row.wonRevenue = Math.round((entry.row.wonRevenue + val) * 100) / 100;
    }
  }

  const rows = [...map.values()].map(({ row, frtSum, frtCount, csatSum }) => ({
    ...row,
    avgFirstResponseMinutes: frtCount > 0 ? Math.round((frtSum / frtCount) * 10) / 10 : null,
    avgCsat: row.csatCount > 0 ? Math.round((csatSum / row.csatCount) * 100) / 100 : null,
  }));

  return rows.sort((a, b) => {
    if (b.wonRevenue !== a.wonRevenue) return b.wonRevenue - a.wonRevenue;
    if (b.dealsWon !== a.dealsWon) return b.dealsWon - a.dealsWon;
    if (b.resolvedCount !== a.resolvedCount) return b.resolvedCount - a.resolvedCount;
    if (b.chatsHandled !== a.chatsHandled) return b.chatsHandled - a.chatsHandled;
    return a.name.localeCompare(b.name);
  });
}

// ------------------------------------------------------------
// CTWA Ads ROI Math
// ------------------------------------------------------------

export interface CtwaConversationInput {
  id: string;
  contact_id?: string | null;
  ad_source_id?: string | null;
  ad_headline?: string | null;
  lead_source?: string | null;
  lead_temperature?: string | null;
}

export interface CtwaDealInput {
  conversation_id?: string | null;
  contact_id?: string | null;
  status?: string | null;
  value?: number | string | null;
}

export interface CtwaAdRow {
  adSourceId: string;
  headline: string;
  leadsCount: number;
  hotLeads: number;
  dealsCount: number;
  wonDeals: number;
  wonRevenue: number;
  conversionRate: number;
}

export function computeCtwaRoi(
  conversations: CtwaConversationInput[],
  deals: CtwaDealInput[],
): CtwaAdRow[] {
  const byAd = new Map<
    string,
    {
      row: CtwaAdRow;
      convIds: Set<string>;
      contactIds: Set<string>;
    }
  >();

  for (const c of conversations) {
    if (c.lead_source !== 'ctwa_ad' && !c.ad_source_id) continue;
    const key = c.ad_source_id?.trim() || 'unknown';
    let entry = byAd.get(key);
    if (!entry) {
      entry = {
        row: {
          adSourceId: key,
          headline: c.ad_headline?.trim() || (key === 'unknown' ? 'CTWA Ad (No ID)' : `Ad ${key}`),
          leadsCount: 0,
          hotLeads: 0,
          dealsCount: 0,
          wonDeals: 0,
          wonRevenue: 0,
          conversionRate: 0,
        },
        convIds: new Set(),
        contactIds: new Set(),
      };
      byAd.set(key, entry);
    }
    if (c.ad_headline?.trim() && entry.row.headline.startsWith('Ad ')) {
      entry.row.headline = c.ad_headline.trim();
    }
    entry.row.leadsCount++;
    if (c.lead_temperature === 'hot') {
      entry.row.hotLeads++;
    }
    entry.convIds.add(c.id);
    if (c.contact_id) entry.contactIds.add(c.contact_id);
  }

  for (const entry of byAd.values()) {
    for (const d of deals) {
      const matched =
        (d.conversation_id && entry.convIds.has(d.conversation_id)) ||
        (d.contact_id && entry.contactIds.has(d.contact_id));
      if (!matched) continue;
      entry.row.dealsCount++;
      if (d.status === 'won') {
        entry.row.wonDeals++;
        const val = Number(d.value ?? 0);
        if (Number.isFinite(val)) {
          entry.row.wonRevenue = Math.round((entry.row.wonRevenue + val) * 100) / 100;
        }
      }
    }
    entry.row.conversionRate =
      entry.row.leadsCount > 0
        ? Math.round((entry.row.wonDeals / entry.row.leadsCount) * 1000) / 10
        : 0;
  }

  return [...byAd.values()]
    .map((e) => e.row)
    .sort((a, b) => b.wonRevenue - a.wonRevenue || b.leadsCount - a.leadsCount);
}

// ------------------------------------------------------------
// Digest period bounds
// ------------------------------------------------------------

export function computeDigestPeriod(
  periodType: 'daily' | 'weekly',
  now: Date = new Date(),
): { start: Date; end: Date } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (periodType === 'weekly' ? 7 : 1));
  return { start, end };
}
