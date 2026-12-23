import type { SupabaseClient } from '@supabase/supabase-js';
import {
  computeAgentLeaderboard,
  computeCtwaRoi,
  computeDigestPeriod,
  parseCtwaReferral,
  type WhatsAppReferralPayload,
} from './phase6';

/**
 * Persist a Meta Click-to-WhatsApp (`referral`) object onto the conversation
 * (always when present) and onto the contact (only if not already attributed).
 * Non-throwing so webhook processing never breaks.
 */
export async function persistCtwaReferral(params: {
  db: SupabaseClient;
  conversationId: string;
  contactId: string;
  referral: WhatsAppReferralPayload | null | undefined;
}): Promise<boolean> {
  const parsed = parseCtwaReferral(params.referral);
  if (!parsed) return false;

  try {
    await params.db
      .from('conversations')
      .update({
        lead_source: parsed.leadSource,
        ctwa_clid: parsed.ctwaClid,
        ad_source_id: parsed.adSourceId,
        ad_headline: parsed.adHeadline,
        ad_body: parsed.adBody,
        ad_source_url: parsed.adSourceUrl,
        ad_referred_at: parsed.adReferredAt,
      })
      .eq('id', params.conversationId);

    const { data: existingContact } = await params.db
      .from('contacts')
      .select('lead_source, ad_source_id')
      .eq('id', params.contactId)
      .maybeSingle();

    if (!existingContact?.lead_source && !existingContact?.ad_source_id) {
      await params.db
        .from('contacts')
        .update({
          lead_source: parsed.leadSource,
          ctwa_clid: parsed.ctwaClid,
          ad_source_id: parsed.adSourceId,
          ad_headline: parsed.adHeadline,
          ad_body: parsed.adBody,
          ad_source_url: parsed.adSourceUrl,
          ad_referred_at: parsed.adReferredAt,
        })
        .eq('id', params.contactId);
    }

    return true;
  } catch (err) {
    console.warn('[ctwa] persistCtwaReferral failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

export interface DigestMetrics {
  periodType: 'daily' | 'weekly';
  newContacts: number;
  conversationsCount: number;
  resolvedConversations: number;
  ctwaLeads: number;
  hotLeads: number;
  ordersCount: number;
  ordersRevenue: number;
  dealsWon: number;
  dealsWonRevenue: number;
  slaBreaches: number;
  avgCsat: number | null;
  topAgentName: string | null;
  topAdHeadline: string | null;
}

/**
 * Compute and upsert a daily or weekly digest report for one account.
 */
export async function generateAccountDigest(params: {
  db: SupabaseClient;
  accountId: string;
  periodType: 'daily' | 'weekly';
  periodStart?: Date;
  periodEnd?: Date;
  notifyAdmins?: boolean;
}): Promise<{ id?: string; metrics: DigestMetrics; created: boolean }> {
  const bounds =
    params.periodStart && params.periodEnd
      ? { start: params.periodStart, end: params.periodEnd }
      : computeDigestPeriod(params.periodType);

  const startIso = bounds.start.toISOString();
  const endIso = bounds.end.toISOString();

  const [contactsRes, convsRes, ordersRes, dealsRes, profilesRes] = await Promise.all([
    params.db
      .from('contacts')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', params.accountId)
      .gte('created_at', startIso)
      .lt('created_at', endIso),
    params.db
      .from('conversations')
      .select(
        'id, contact_id, assigned_agent_id, status, first_inbound_at, first_agent_reply_at, sla_breached, csat_score, lead_source, ad_source_id, ad_headline, lead_temperature',
      )
      .eq('account_id', params.accountId)
      .gte('created_at', startIso)
      .lt('created_at', endIso),
    params.db
      .from('orders')
      .select('total_amount, status')
      .eq('account_id', params.accountId)
      .gte('created_at', startIso)
      .lt('created_at', endIso),
    params.db
      .from('deals')
      .select('conversation_id, contact_id, status, value, user_id')
      .eq('account_id', params.accountId)
      .gte('updated_at', startIso)
      .lt('updated_at', endIso),
    params.db
      .from('profiles')
      .select('user_id, full_name, email, account_role')
      .eq('account_id', params.accountId),
  ]);

  const convs = convsRes.data ?? [];
  const orders = ordersRes.data ?? [];
  const deals = dealsRes.data ?? [];
  const members = (profilesRes.data ?? []).map((p) => ({
    user_id: p.user_id as string,
    full_name: (p.full_name as string | null) ?? null,
    email: (p.email as string | null) ?? null,
    role: (p.account_role as string | null) ?? null,
  }));

  const resolvedConversations = convs.filter((c) => c.status === 'closed').length;
  const ctwaLeads = convs.filter((c) => c.lead_source === 'ctwa_ad' || Boolean(c.ad_source_id)).length;
  const hotLeads = convs.filter((c) => c.lead_temperature === 'hot').length;
  const slaBreaches = convs.filter((c) => Boolean(c.sla_breached)).length;

  const csatValues = convs
    .map((c) => c.csat_score)
    .filter((v): v is number => typeof v === 'number' && v >= 1 && v <= 5);
  const avgCsat =
    csatValues.length > 0
      ? Math.round((csatValues.reduce((a, b) => a + b, 0) / csatValues.length) * 100) / 100
      : null;

  const nonCancelledOrders = orders.filter((o) => o.status !== 'cancelled');
  const ordersRevenue =
    Math.round(
      nonCancelledOrders.reduce((acc, o) => acc + (Number(o.total_amount) || 0), 0) * 100,
    ) / 100;

  const wonDeals = deals.filter((d) => d.status === 'won');
  const dealsWonRevenue =
    Math.round(wonDeals.reduce((acc, d) => acc + (Number(d.value) || 0), 0) * 100) / 100;

  const leaderboard = computeAgentLeaderboard({
    members,
    conversations: convs.map((c) => ({
      ...c,
      assigned_to: (c.assigned_agent_id as string | null) ?? null,
    })),
    deals: deals.map((d) => ({
      owner_id: (d.user_id as string | null) ?? null,
      status: (d.status as string | null) ?? null,
      value: d.value as number | null,
    })),
  });
  const topAgent = leaderboard[0];

  const ctwa = computeCtwaRoi(convs, deals);
  const topAd = ctwa[0];

  const metrics: DigestMetrics = {
    periodType: params.periodType,
    newContacts: contactsRes.count ?? 0,
    conversationsCount: convs.length,
    resolvedConversations,
    ctwaLeads,
    hotLeads,
    ordersCount: nonCancelledOrders.length,
    ordersRevenue,
    dealsWon: wonDeals.length,
    dealsWonRevenue,
    slaBreaches,
    avgCsat,
    topAgentName: topAgent && (topAgent.chatsHandled > 0 || topAgent.dealsWon > 0) ? topAgent.name : null,
    topAdHeadline: topAd ? topAd.headline : null,
  };

  const { data: existing } = await params.db
    .from('digest_reports')
    .select('id')
    .eq('account_id', params.accountId)
    .eq('period_type', params.periodType)
    .eq('period_start', startIso)
    .maybeSingle();

  let digestId = existing?.id as string | undefined;
  let created = false;

  if (!digestId) {
    const { data: inserted } = await params.db
      .from('digest_reports')
      .insert({
        account_id: params.accountId,
        period_type: params.periodType,
        period_start: startIso,
        period_end: endIso,
        metrics,
      })
      .select('id')
      .maybeSingle();
    digestId = inserted?.id as string | undefined;
    created = Boolean(digestId);
  } else {
    await params.db
      .from('digest_reports')
      .update({ metrics, period_end: endIso })
      .eq('id', digestId);
  }

  if (created && params.notifyAdmins) {
    const admins = members.filter((m) => m.role === 'owner' || m.role === 'admin');
    if (admins.length > 0) {
      const label = params.periodType === 'weekly' ? 'Weekly Digest' : 'Daily Digest';
      await params.db.from('notifications').insert(
        admins.map((a) => ({
          account_id: params.accountId,
          user_id: a.user_id,
          type: 'digest_ready',
          title: `${label} Ready`,
          body: `${metrics.conversationsCount} chats · ${metrics.newContacts} new contacts · ${metrics.dealsWon} deals won · ${metrics.ordersCount} orders`,
        })),
      );
    }
  }

  return { id: digestId, metrics, created };
}

/**
 * Cron helper: generate yesterday's daily digest for every account, and
 * on Mondays (UTC day 1) also generate last week's weekly digest.
 */
export async function runScheduledDigests(
  db: SupabaseClient,
  now: Date = new Date(),
): Promise<{ dailyCreated: number; weeklyCreated: number }> {
  const { data: accounts } = await db.from('accounts').select('id').limit(200);
  if (!accounts || accounts.length === 0) {
    return { dailyCreated: 0, weeklyCreated: 0 };
  }

  let dailyCreated = 0;
  let weeklyCreated = 0;
  const isMonday = now.getUTCDay() === 1;

  for (const acc of accounts) {
    try {
      const dailyBounds = computeDigestPeriod('daily', now);
      const dRes = await generateAccountDigest({
        db,
        accountId: acc.id as string,
        periodType: 'daily',
        periodStart: dailyBounds.start,
        periodEnd: dailyBounds.end,
        notifyAdmins: true,
      });
      if (dRes.created) dailyCreated++;

      if (isMonday) {
        const weeklyBounds = computeDigestPeriod('weekly', now);
        const wRes = await generateAccountDigest({
          db,
          accountId: acc.id as string,
          periodType: 'weekly',
          periodStart: weeklyBounds.start,
          periodEnd: weeklyBounds.end,
          notifyAdmins: true,
        });
        if (wRes.created) weeklyCreated++;
      }
    } catch (err) {
      console.warn('[digests] failed for account:', acc.id, err instanceof Error ? err.message : err);
    }
  }

  return { dailyCreated, weeklyCreated };
}
