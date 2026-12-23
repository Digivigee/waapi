// ============================================================
// Phase 5 pure helpers:
//   - Drip step scheduling & reply-stop logic
//   - Deterministic A/B split distribution
//   - A/B stats & winner calculation
//   - Meta WhatsApp Flows `nfm_reply` payload parsing
// ============================================================

export interface DripStepLike {
  step_order: number;
  delay_minutes: number;
}

/**
 * Compute when a drip step should be dispatched relative to a base time
 * (enrollment time for step 1, or previous step send time for subsequent steps).
 */
export function computeNextDripSendAt(
  steps: DripStepLike[],
  currentStepOrder: number,
  from: Date = new Date(),
): { nextStepOrder: number; nextSendAt: string } | null {
  const ordered = [...steps].sort((a, b) => a.step_order - b.step_order);
  const next = ordered.find((s) => s.step_order > currentStepOrder);
  if (!next) return null;

  const delayMs = Math.max(0, Number(next.delay_minutes) || 0) * 60_000;
  return {
    nextStepOrder: next.step_order,
    nextSendAt: new Date(from.getTime() + delayMs).toISOString(),
  };
}

/**
 * Decide whether an active enrollment should be stopped on customer reply.
 */
export function shouldStopEnrollmentOnReply(params: {
  enrollmentStatus: string;
  stopOnReply: boolean;
}): boolean {
  return params.enrollmentStatus === 'active' && params.stopOnReply === true;
}

/**
 * Human-readable delay label (e.g. "Immediate", "2h", "Day 1", "Day 3").
 */
export function formatDripDelay(delayMinutes: number): string {
  const mins = Math.max(0, Math.floor(delayMinutes));
  if (mins === 0) return 'Immediate';
  if (mins % 1440 === 0) {
    const days = mins / 1440;
    return `Day ${days}`;
  }
  if (mins % 60 === 0) {
    return `${mins / 60}h`;
  }
  return `${mins}m`;
}

// ------------------------------------------------------------
// Broadcast A/B Testing
// ------------------------------------------------------------

export type AbVariant = 'A' | 'B';

/**
 * Simple deterministic 32-bit FNV-1a hash so the same `(broadcastSeed, contactKey)`
 * always maps to the same variant bucket `0..99`.
 */
export function hashToBucket(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 100;
}

/**
 * Deterministically assign `'A'` or `'B'` using `splitPercent` (percentage going to A).
 */
export function assignAbVariant(params: {
  contactKey: string;
  broadcastSeed?: string;
  splitPercent: number;
  abTestEnabled: boolean;
}): AbVariant {
  if (!params.abTestEnabled) return 'A';
  const pct = Math.min(90, Math.max(10, Math.round(params.splitPercent || 50)));
  const seed = `${params.broadcastSeed ?? 'broadcast'}:${params.contactKey}`;
  return hashToBucket(seed) < pct ? 'A' : 'B';
}

export interface AbVariantStats {
  variant: AbVariant;
  total: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  replied: number;
  readRate: number;
  replyRate: number;
}

export interface AbTestSummary {
  variantA: AbVariantStats;
  variantB: AbVariantStats;
  winner: 'A' | 'B' | 'tie';
}

function roundPct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function computeAbStats(
  recipients: Array<{ ab_variant?: string | null; status?: string | null; replied_at?: string | null }>,
): AbTestSummary {
  const makeEmpty = (variant: AbVariant): AbVariantStats => ({
    variant,
    total: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    replied: 0,
    readRate: 0,
    replyRate: 0,
  });

  const a = makeEmpty('A');
  const b = makeEmpty('B');

  for (const r of recipients) {
    const bucket = r.ab_variant === 'B' ? b : a;
    bucket.total++;
    const st = r.status ?? '';
    if (st === 'failed') {
      bucket.failed++;
    } else if (st === 'sent' || st === 'delivered' || st === 'read' || st === 'replied') {
      bucket.sent++;
    }
    if (st === 'delivered' || st === 'read' || st === 'replied') {
      bucket.delivered++;
    }
    if (st === 'read' || st === 'replied') {
      bucket.read++;
    }
    if (st === 'replied' || Boolean(r.replied_at)) {
      bucket.replied++;
    }
  }

  a.readRate = roundPct(a.read, a.sent);
  a.replyRate = roundPct(a.replied, a.sent);
  b.readRate = roundPct(b.read, b.sent);
  b.replyRate = roundPct(b.replied, b.sent);

  let winner: 'A' | 'B' | 'tie' = 'tie';
  if (a.replyRate > b.replyRate) winner = 'A';
  else if (b.replyRate > a.replyRate) winner = 'B';
  else if (a.readRate > b.readRate) winner = 'A';
  else if (b.readRate > a.readRate) winner = 'B';

  return { variantA: a, variantB: b, winner };
}

// ------------------------------------------------------------
// Meta WhatsApp Flows (`nfm_reply`) parsing
// ------------------------------------------------------------

export interface ParsedNfmReply {
  metaFlowId: string | null;
  responseJson: Record<string, unknown>;
  summaryText: string;
}

export function parseNfmReplyPayload(
  nfmReply: { response_json?: string | Record<string, unknown>; body?: string; name?: string } | null | undefined,
): ParsedNfmReply | null {
  if (!nfmReply) return null;

  let parsed: Record<string, unknown> = {};
  if (typeof nfmReply.response_json === 'string') {
    try {
      const obj = JSON.parse(nfmReply.response_json);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        parsed = obj as Record<string, unknown>;
      } else {
        parsed = { raw: nfmReply.response_json };
      }
    } catch {
      parsed = { raw: nfmReply.response_json };
    }
  } else if (nfmReply.response_json && typeof nfmReply.response_json === 'object' && !Array.isArray(nfmReply.response_json)) {
    parsed = nfmReply.response_json;
  }

  const metaFlowId =
    typeof parsed.flow_token === 'string' && parsed.flow_token.trim()
      ? parsed.flow_token.split(':')[0] || null
      : null;

  const entries = Object.entries(parsed)
    .filter(([k]) => k !== 'flow_token')
    .slice(0, 12)
    .map(([k, v]) => {
      const value = typeof v === 'string' ? v : JSON.stringify(v);
      return `- ${k.replace(/_/g, ' ')}: ${value}`;
    });

  const header = nfmReply.body?.trim() || '📋 WhatsApp Flow Submission';
  const summaryText = entries.length > 0 ? `${header}\n${entries.join('\n')}` : header;

  return {
    metaFlowId,
    responseJson: parsed,
    summaryText,
  };
}
