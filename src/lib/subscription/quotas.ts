import type { SupabaseClient } from '@supabase/supabase-js';
import { PlanLimitExceededError } from '@/lib/auth/account';
import { evaluateQuota, type QuotaCheckResult } from '@/lib/platform/phase7';

export interface AccountQuotasSnapshot {
  planId: string | null;
  planName: string;
  monthStart: string;
  quotas: {
    whatsappNumbers: QuotaCheckResult;
    contacts: QuotaCheckResult;
    monthlyBroadcasts: QuotaCheckResult;
    monthlyAiCalls: QuotaCheckResult;
    teamMembers: QuotaCheckResult;
  };
}

function getMonthStartIso(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export async function getAccountQuotas(
  db: SupabaseClient,
  accountId: string,
): Promise<AccountQuotasSnapshot> {
  const monthStart = getMonthStartIso();

  let planId: string | null = null;
  let planName = 'Starter';
  let maxWhatsApp: number | null = null;
  let maxContacts: number | null = null;
  let maxBroadcasts: number | null = null;
  let maxAiCredits: number | null = null;
  let maxTeamMembers: number | null = null;

  // Read active subscription & plan limits gracefully (table columns may be NULL = unlimited).
  try {
    const { data: sub } = await db
      .from('account_subscriptions')
      .select('plan_id, subscription_plans(*)')
      .eq('account_id', accountId)
      .maybeSingle();

    const plan = sub
      ? ((Array.isArray(sub.subscription_plans)
          ? sub.subscription_plans[0]
          : sub.subscription_plans) as Record<string, unknown> | null)
      : null;

    if (plan) {
      planId = (plan.id as string | null) ?? (sub?.plan_id as string | null) ?? null;
      planName = String(plan.name ?? 'Starter');
      maxWhatsApp =
        typeof plan.max_whatsapp_numbers === 'number' ? plan.max_whatsapp_numbers : null;
      maxContacts =
        typeof plan.max_contacts === 'number' ? plan.max_contacts : null;
      maxBroadcasts =
        typeof plan.max_monthly_broadcasts === 'number' ? plan.max_monthly_broadcasts : null;
      maxAiCredits =
        typeof plan.max_ai_credits_monthly === 'number' ? plan.max_ai_credits_monthly : null;
      maxTeamMembers =
        typeof plan.max_team_members === 'number' ? plan.max_team_members : null;
    }
  } catch {
    // Fallback to unlimited defaults if subscription tables aren't initialized
  }

  const [waRes, contactsRes, broadcastsRes, aiRes, membersRes] = await Promise.all([
    db
      .from('whatsapp_config')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId),
    db
      .from('contacts')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId),
    db
      .from('broadcast_recipients')
      .select('id, broadcast:broadcasts!inner(account_id)', { count: 'exact', head: true })
      .eq('broadcast.account_id', accountId)
      .gte('created_at', monthStart),
    db
      .from('ai_usage_log')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId)
      .gte('created_at', monthStart),
    db
      .from('profiles')
      .select('user_id', { count: 'exact', head: true })
      .eq('account_id', accountId),
  ]);

  return {
    planId,
    planName,
    monthStart,
    quotas: {
      whatsappNumbers: evaluateQuota(waRes.count ?? 0, maxWhatsApp),
      contacts: evaluateQuota(contactsRes.count ?? 0, maxContacts),
      monthlyBroadcasts: evaluateQuota(broadcastsRes.count ?? 0, maxBroadcasts),
      monthlyAiCalls: evaluateQuota(aiRes.count ?? 0, maxAiCredits),
      teamMembers: evaluateQuota(membersRes.count ?? 0, maxTeamMembers),
    },
  };
}

/**
 * Throws PlanLimitExceededError ONLY when the plan explicitly specifies a
 * positive integer cap and current usage has reached or exceeded it.
 */
export async function assertQuotaAvailable(
  db: SupabaseClient,
  accountId: string,
  metric: keyof AccountQuotasSnapshot['quotas'],
  label: string,
): Promise<void> {
  const snapshot = await getAccountQuotas(db, accountId);
  const q = snapshot.quotas[metric];
  if (!q.unlimited && !q.allowed && q.limit !== null) {
    throw new PlanLimitExceededError(
      `Your ${snapshot.planName} plan limit for ${label} (${q.limit.toLocaleString()}) has been reached. Upgrade to increase your quota.`,
    );
  }
}
