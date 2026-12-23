import type { ChatMessage } from './types';

export type AiSentiment = 'positive' | 'neutral' | 'negative';
export type LeadTemperature = 'hot' | 'warm' | 'cold';

export interface SummaryResult {
  summary: string;
  nextAction: string;
  sentiment: AiSentiment;
}

export interface LeadScoreResult {
  score: number;
  temperature: LeadTemperature;
  sentiment: AiSentiment;
  reason: string;
  shouldAutoTag: boolean;
}

export interface PipelineStageOption {
  id: string;
  name: string;
}

export interface DealCandidateResult {
  shouldCreateDeal: boolean;
  title: string;
  estimatedValue: number;
  currency: string;
  stageId: string | null;
  summary: string;
  confidence: number;
}

export function scoreToTemperature(score: number): LeadTemperature {
  const clamped = Math.min(100, Math.max(0, Math.round(Number(score) || 0)));
  if (clamped >= 75) return 'hot';
  if (clamped >= 40) return 'warm';
  return 'cold';
}

export function clampScore(score: unknown, fallback = 50): number {
  const n = Number(score);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, Math.round(n)));
}

function normalizeSentiment(raw: unknown): AiSentiment {
  if (raw === 'positive' || raw === 'negative' || raw === 'neutral') return raw;
  return 'neutral';
}

/**
 * Safely extract a JSON object from raw LLM output (strips markdown fences
 * and leading/trailing chatter).
 */
export function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();

  // Strip ```json ... ``` fences if present
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try slicing from first { to last }
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(candidate.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function formatTranscriptForPrompt(messages: ChatMessage[]): string {
  if (messages.length === 0) return '(empty conversation)';
  return messages
    .map((m) => `${m.role === 'user' ? 'Customer' : 'Agent'}: ${m.content}`)
    .join('\n');
}

export function buildSummarizePrompt(): string {
  return [
    'You are a CRM sales analyst.',
    'Analyze the WhatsApp conversation and respond with STRICT JSON ONLY (no markdown, no explanation):',
    '{',
    '  "summary": "2-3 concise sentences covering customer intent, key requirements, and open questions.",',
    '  "nextAction": "One clear recommended next action for the sales agent.",',
    '  "sentiment": "positive" | "neutral" | "negative"',
    '}',
  ].join('\n');
}

export function parseSummaryResponse(raw: string): SummaryResult {
  const obj = extractJsonObject(raw);
  if (!obj) {
    const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 320);
    return {
      summary: cleaned || 'Unable to generate summary from this conversation.',
      nextAction: 'Review the latest customer messages and follow up.',
      sentiment: 'neutral',
    };
  }

  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim()
      : 'No summary available.';
  const nextAction =
    typeof obj.nextAction === 'string' && obj.nextAction.trim()
      ? obj.nextAction.trim()
      : typeof obj.next_action === 'string' && obj.next_action.trim()
        ? obj.next_action.trim()
        : 'Follow up with the customer.';

  return {
    summary,
    nextAction,
    sentiment: normalizeSentiment(obj.sentiment),
  };
}

export function buildLeadScorePrompt(): string {
  return [
    'You are a B2B/B2C WhatsApp lead-qualification specialist.',
    'Score the customer purchase intent from 0 to 100:',
    '- 75 to 100 = "hot" (explicit pricing/buying intent, urgency, order request)',
    '- 40 to 74 = "warm" (asking questions, comparing options, engaged)',
    '- 0 to 39 = "cold" (greeting only, spam, low intent, opted out)',
    'Respond with STRICT JSON ONLY:',
    '{',
    '  "score": number (0-100),',
    '  "temperature": "hot" | "warm" | "cold",',
    '  "sentiment": "positive" | "neutral" | "negative",',
    '  "reason": "One concise sentence explaining the score.",',
    '  "shouldAutoTag": boolean',
    '}',
  ].join('\n');
}

export function parseLeadScoreResponse(raw: string): LeadScoreResult {
  const obj = extractJsonObject(raw);
  if (!obj) {
    return {
      score: 40,
      temperature: 'warm',
      sentiment: 'neutral',
      reason: 'Fallback score: AI returned non-JSON output.',
      shouldAutoTag: false,
    };
  }

  const score = clampScore(obj.score, 40);
  // Always derive temperature deterministically from score so thresholds stay consistent.
  const temperature = scoreToTemperature(score);
  const reason =
    typeof obj.reason === 'string' && obj.reason.trim()
      ? obj.reason.trim()
      : `Scored ${score}/100 (${temperature}).`;

  return {
    score,
    temperature,
    sentiment: normalizeSentiment(obj.sentiment),
    reason,
    shouldAutoTag: obj.shouldAutoTag === true || obj.should_auto_tag === true || score >= 75,
  };
}

export function buildExtractDealPrompt(
  stages: PipelineStageOption[],
  defaultCurrency = 'INR',
): string {
  const stageList =
    stages.length > 0
      ? stages.map((s) => `- ${s.id}: ${s.name}`).join('\n')
      : '(no stages provided)';

  return [
    'You are a CRM deal-extraction assistant.',
    `Default currency is ${defaultCurrency}.`,
    'Available pipeline stages:',
    stageList,
    'Extract a sales deal candidate from the WhatsApp conversation. Respond with STRICT JSON ONLY:',
    '{',
    '  "shouldCreateDeal": boolean,',
    '  "title": "Short deal title (3-8 words)",',
    '  "estimatedValue": number (0 if unknown),',
    `  "currency": "${defaultCurrency}",`,
    '  "stageId": "matching stage id from the list above or null",',
    '  "summary": "1-2 sentences describing the opportunity.",',
    '  "confidence": number (0-100)',
    '}',
  ].join('\n');
}

export function parseDealCandidateResponse(
  raw: string,
  stages: PipelineStageOption[],
  defaultCurrency = 'INR',
): DealCandidateResult {
  const firstStageId = stages[0]?.id ?? null;
  const obj = extractJsonObject(raw);
  if (!obj) {
    return {
      shouldCreateDeal: false,
      title: 'New WhatsApp Inquiry',
      estimatedValue: 0,
      currency: defaultCurrency,
      stageId: firstStageId,
      summary: raw.trim().slice(0, 240) || 'Unable to parse deal details.',
      confidence: 0,
    };
  }

  const validStageIds = new Set(stages.map((s) => s.id));
  const rawStageId = typeof obj.stageId === 'string' ? obj.stageId.trim() : '';
  const stageId = validStageIds.has(rawStageId) ? rawStageId : firstStageId;

  const estimated = Number(obj.estimatedValue ?? obj.estimated_value ?? 0);
  const currency =
    typeof obj.currency === 'string' && obj.currency.trim()
      ? obj.currency.trim().toUpperCase()
      : defaultCurrency;

  return {
    shouldCreateDeal: obj.shouldCreateDeal === true || obj.should_create_deal === true,
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim().slice(0, 120)
        : 'New WhatsApp Deal',
    estimatedValue: Number.isFinite(estimated) && estimated >= 0 ? Math.round(estimated * 100) / 100 : 0,
    currency,
    stageId,
    summary: typeof obj.summary === 'string' ? obj.summary.trim() : '',
    confidence: clampScore(obj.confidence, 50),
  };
}

/**
 * Prevent duplicate auto-deals on the same conversation.
 */
export function hasExistingOpenDeal(
  existingDeals: Array<{ status?: string | null; conversation_id?: string | null }>,
  conversationId: string,
): boolean {
  return existingDeals.some(
    (d) =>
      d.conversation_id === conversationId &&
      d.status !== 'lost' &&
      d.status !== 'cancelled',
  );
}

const LOW_SIGNAL_RE = /^(hi|hello|hey|ok|okay|k|thanks|thank you|thx|yes|no|sure|good|gm|gn|namaste|👍|🙏|👋|\.)+$/i;

/**
 * Lightweight guard so webhook auto-scoring doesn't spend AI credits on
 * greetings/acks or re-score the same thread inside a cooldown window.
 */
export function shouldTriggerAutoScore(params: {
  inboundText: string;
  leadScoredAt?: string | null;
  cooldownMinutes?: number;
  now?: Date;
}): boolean {
  const text = params.inboundText.trim();
  if (text.length < 8) return false;
  if (LOW_SIGNAL_RE.test(text)) return false;

  if (params.leadScoredAt) {
    const lastMs = new Date(params.leadScoredAt).getTime();
    const cooldownMs = (params.cooldownMinutes ?? 10) * 60_000;
    const nowMs = (params.now ?? new Date()).getTime();
    if (Number.isFinite(lastMs) && nowMs - lastMs < cooldownMs) {
      return false;
    }
  }

  return true;
}
