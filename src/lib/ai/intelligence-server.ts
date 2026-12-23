import type { SupabaseClient } from '@supabase/supabase-js';
import { loadAiConfig } from './config';
import { buildConversationContext } from './context';
import { generateReply } from './generate';
import { logAiUsage } from './usage';
import {
  buildExtractDealPrompt,
  buildLeadScorePrompt,
  buildSummarizePrompt,
  formatTranscriptForPrompt,
  hasExistingOpenDeal,
  parseDealCandidateResponse,
  parseLeadScoreResponse,
  parseSummaryResponse,
  shouldTriggerAutoScore,
  type DealCandidateResult,
  type LeadScoreResult,
  type PipelineStageOption,
  type SummaryResult,
} from './intelligence';

const TEMP_TAG_COLORS: Record<'hot' | 'warm' | 'cold', string> = {
  hot: '#ef4444',
  warm: '#f59e0b',
  cold: '#3b82f6',
};

async function syncTemperatureTag(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
  userId: string | null,
  temperature: 'hot' | 'warm' | 'cold',
): Promise<void> {
  try {
    const { data: allTags } = await db
      .from('tags')
      .select('id, name')
      .eq('account_id', accountId)
      .in('name', ['hot', 'warm', 'cold']);

    const tagMap = new Map<string, string>();
    for (const t of allTags ?? []) {
      tagMap.set((t.name as string).toLowerCase(), t.id as string);
    }

    let targetTagId = tagMap.get(temperature);
    if (!targetTagId && userId) {
      const { data: created } = await db
        .from('tags')
        .insert({
          account_id: accountId,
          user_id: userId,
          name: temperature,
          color: TEMP_TAG_COLORS[temperature],
        })
        .select('id')
        .single();
      targetTagId = created?.id as string | undefined;
    }
    if (!targetTagId) return;

    // Remove competing temperature tags so contact has at most one.
    const otherTempIds = (['hot', 'warm', 'cold'] as const)
      .filter((name) => name !== temperature)
      .map((name) => tagMap.get(name))
      .filter((id): id is string => Boolean(id));

    if (otherTempIds.length > 0) {
      await db
        .from('contact_tags')
        .delete()
        .eq('contact_id', contactId)
        .in('tag_id', otherTempIds);
    }

    const { data: existingJoin } = await db
      .from('contact_tags')
      .select('id')
      .eq('contact_id', contactId)
      .eq('tag_id', targetTagId)
      .maybeSingle();

    if (!existingJoin) {
      await db.from('contact_tags').insert({
        contact_id: contactId,
        tag_id: targetTagId,
      });
    }
  } catch (err) {
    console.warn('[ai/intelligence] tag sync failed:', err instanceof Error ? err.message : err);
  }
}

export async function runSummarizeConversation(params: {
  db: SupabaseClient;
  adminDb: SupabaseClient;
  accountId: string;
  conversationId: string;
  mode?: 'draft' | 'auto_reply';
}): Promise<SummaryResult & { updatedAt: string }> {
  const config = await loadAiConfig(params.adminDb, params.accountId, { requireActive: true });
  if (!config) throw new Error('AI provider is not configured or active for this account.');

  const messages = await buildConversationContext(params.adminDb, params.conversationId, 30);
  const transcript = formatTranscriptForPrompt(messages);

  const result = await generateReply({
    config,
    systemPrompt: buildSummarizePrompt(),
    messages: [{ role: 'user', content: transcript }],
  });

  await logAiUsage(params.adminDb, {
    accountId: params.accountId,
    conversationId: params.conversationId,
    mode: params.mode ?? 'draft',
    provider: config.provider,
    model: config.model,
    usage: result.usage,
  });

  const parsed = parseSummaryResponse(result.text);
  const updatedAt = new Date().toISOString();

  await params.db
    .from('conversations')
    .update({
      ai_summary: parsed.summary,
      ai_summary_next_action: parsed.nextAction,
      ai_sentiment: parsed.sentiment,
      ai_summary_updated_at: updatedAt,
    })
    .eq('id', params.conversationId)
    .eq('account_id', params.accountId);

  return { ...parsed, updatedAt };
}

export async function runScoreLeadConversation(params: {
  db: SupabaseClient;
  adminDb: SupabaseClient;
  accountId: string;
  conversationId: string;
  contactId: string;
  actorUserId: string | null;
  autoTag?: boolean;
  mode?: 'draft' | 'auto_reply';
}): Promise<LeadScoreResult & { scoredAt: string }> {
  const config = await loadAiConfig(params.adminDb, params.accountId, { requireActive: true });
  if (!config) throw new Error('AI provider is not configured or active for this account.');

  const messages = await buildConversationContext(params.adminDb, params.conversationId, 30);
  const transcript = formatTranscriptForPrompt(messages);

  const result = await generateReply({
    config,
    systemPrompt: buildLeadScorePrompt(),
    messages: [{ role: 'user', content: transcript }],
  });

  await logAiUsage(params.adminDb, {
    accountId: params.accountId,
    conversationId: params.conversationId,
    mode: params.mode ?? 'draft',
    provider: config.provider,
    model: config.model,
    usage: result.usage,
  });

  const parsed = parseLeadScoreResponse(result.text);
  const scoredAt = new Date().toISOString();

  await Promise.all([
    params.db
      .from('conversations')
      .update({
        lead_score: parsed.score,
        lead_temperature: parsed.temperature,
        ai_sentiment: parsed.sentiment,
        lead_score_reason: parsed.reason,
        lead_scored_at: scoredAt,
      })
      .eq('id', params.conversationId)
      .eq('account_id', params.accountId),
    params.db
      .from('contacts')
      .update({
        lead_score: parsed.score,
        lead_temperature: parsed.temperature,
        lead_scored_at: scoredAt,
      })
      .eq('id', params.contactId)
      .eq('account_id', params.accountId),
  ]);

  if (params.autoTag !== false) {
    await syncTemperatureTag(
      params.adminDb,
      params.accountId,
      params.contactId,
      params.actorUserId,
      parsed.temperature,
    );
  }

  return { ...parsed, scoredAt };
}

export async function runExtractDealFromConversation(params: {
  db: SupabaseClient;
  adminDb: SupabaseClient;
  accountId: string;
  conversationId: string;
  contactId: string;
  actorUserId: string | null;
  create?: boolean;
  forceCreate?: boolean;
  override?: Partial<Pick<DealCandidateResult, 'title' | 'estimatedValue' | 'currency' | 'stageId' | 'summary'>>;
  mode?: 'draft' | 'auto_reply';
}): Promise<{
  candidate: DealCandidateResult;
  stages: PipelineStageOption[];
  pipelineId: string | null;
  existingDealId: string | null;
  createdDeal: Record<string, unknown> | null;
}> {
  const { data: pipelines } = await params.adminDb
    .from('pipelines')
    .select('id, name, stages:pipeline_stages(id, name, position)')
    .eq('account_id', params.accountId)
    .order('created_at', { ascending: true });

  const defaultPipeline = (pipelines ?? [])[0] ?? null;

  const pipelineId = (defaultPipeline?.id as string | undefined) ?? null;
  const stages: PipelineStageOption[] = Array.isArray(defaultPipeline?.stages)
    ? [...defaultPipeline.stages]
        .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
        .map((s) => ({ id: s.id as string, name: s.name as string }))
    : [];

  const { data: existingDeals } = await params.adminDb
    .from('deals')
    .select('id, status, conversation_id')
    .eq('account_id', params.accountId)
    .eq('conversation_id', params.conversationId);

  const alreadyOpen = hasExistingOpenDeal(existingDeals ?? [], params.conversationId);
  const existingDealId =
    alreadyOpen && existingDeals?.[0]?.id ? (existingDeals[0].id as string) : null;

  const { data: acct } = await params.adminDb
    .from('accounts')
    .select('default_currency')
    .eq('id', params.accountId)
    .maybeSingle();
  const defaultCurrency =
    typeof acct?.default_currency === 'string' && acct.default_currency
      ? acct.default_currency
      : 'INR';

  let candidate: DealCandidateResult;
  if (params.override?.title && params.create) {
    candidate = {
      shouldCreateDeal: true,
      title: params.override.title,
      estimatedValue: params.override.estimatedValue ?? 0,
      currency: params.override.currency ?? defaultCurrency,
      stageId: params.override.stageId ?? stages[0]?.id ?? null,
      summary: params.override.summary ?? '',
      confidence: 100,
    };
  } else {
    const config = await loadAiConfig(params.adminDb, params.accountId, { requireActive: true });
    if (!config) throw new Error('AI provider is not configured or active for this account.');

    const messages = await buildConversationContext(params.adminDb, params.conversationId, 30);
    const transcript = formatTranscriptForPrompt(messages);

    const result = await generateReply({
      config,
      systemPrompt: buildExtractDealPrompt(stages, defaultCurrency),
      messages: [{ role: 'user', content: transcript }],
    });

    await logAiUsage(params.adminDb, {
      accountId: params.accountId,
      conversationId: params.conversationId,
      mode: params.mode ?? 'draft',
      provider: config.provider,
      model: config.model,
      usage: result.usage,
    });

    candidate = parseDealCandidateResponse(result.text, stages, defaultCurrency);
  }

  let createdDeal: Record<string, unknown> | null = null;
  if (
    params.create &&
    pipelineId &&
    candidate.stageId &&
    (!alreadyOpen || params.forceCreate)
  ) {
    const { data: deal, error } = await params.adminDb
      .from('deals')
      .insert({
        account_id: params.accountId,
        user_id: params.actorUserId,
        pipeline_id: pipelineId,
        stage_id: candidate.stageId,
        contact_id: params.contactId,
        conversation_id: params.conversationId,
        title: candidate.title,
        value: candidate.estimatedValue,
        currency: candidate.currency,
        notes: candidate.summary || null,
        status: 'open',
      })
      .select('*')
      .single();

    if (!error && deal) {
      createdDeal = deal as Record<string, unknown>;
    }
  }

  return {
    candidate,
    stages,
    pipelineId,
    existingDealId,
    createdDeal,
  };
}

/**
 * Best-effort inbound webhook hook for Phase 4 auto-scoring & hot-lead
 * auto-deal creation. Never throws.
 */
export async function maybeAutoScoreInboundConversation(params: {
  adminDb: SupabaseClient;
  accountId: string;
  conversationId: string;
  contactId: string;
  configOwnerUserId: string;
  inboundText: string;
}): Promise<void> {
  try {
    const config = await loadAiConfig(params.adminDb, params.accountId, { requireActive: true });
    if (!config || !config.autoScoreLeads) return;

    const { data: conv } = await params.adminDb
      .from('conversations')
      .select('id, lead_scored_at, assigned_agent_id')
      .eq('id', params.conversationId)
      .maybeSingle();

    if (
      !shouldTriggerAutoScore({
        inboundText: params.inboundText,
        leadScoredAt: (conv?.lead_scored_at as string | null) ?? null,
        cooldownMinutes: 10,
      })
    ) {
      return;
    }

    const scored = await runScoreLeadConversation({
      db: params.adminDb,
      adminDb: params.adminDb,
      accountId: params.accountId,
      conversationId: params.conversationId,
      contactId: params.contactId,
      actorUserId: params.configOwnerUserId,
      autoTag: true,
      mode: 'auto_reply',
    });

    const minScore = config.autoDealMinScore ?? 75;
    if (config.autoCreateDeals && scored.score >= minScore) {
      const outcome = await runExtractDealFromConversation({
        db: params.adminDb,
        adminDb: params.adminDb,
        accountId: params.accountId,
        conversationId: params.conversationId,
        contactId: params.contactId,
        actorUserId: (conv?.assigned_agent_id as string | null) ?? params.configOwnerUserId,
        create: true,
        mode: 'auto_reply',
      });

      if (outcome.createdDeal) {
        const notifyUserId =
          (conv?.assigned_agent_id as string | null) ?? params.configOwnerUserId;
        await params.adminDb.from('notifications').insert({
          account_id: params.accountId,
          user_id: notifyUserId,
          type: 'deal_created',
          conversation_id: params.conversationId,
          contact_id: params.contactId,
          actor_user_id: null,
          title: `Hot lead deal created (${scored.score}/100)`,
          body: outcome.candidate.title,
        });
      }
    }
  } catch (err) {
    console.warn('[ai/auto-score] failed:', err instanceof Error ? err.message : err);
  }
}
