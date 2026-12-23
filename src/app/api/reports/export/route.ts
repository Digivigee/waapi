import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { computeAgentLeaderboard, rowsToCsv } from '@/lib/analytics/phase6';

type ExportType = 'contacts' | 'conversations' | 'broadcasts' | 'orders' | 'deals' | 'leaderboard';

const VALID_TYPES = new Set<ExportType>([
  'contacts',
  'conversations',
  'broadcasts',
  'orders',
  'deals',
  'leaderboard',
]);

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const type = (url.searchParams.get('type') ?? '').trim() as ExportType;
    const from = url.searchParams.get('from')?.trim() || null;
    const to = url.searchParams.get('to')?.trim() || null;
    const whatsappConfigId = url.searchParams.get('whatsappConfigId')?.trim() || null;

    if (!VALID_TYPES.has(type)) {
      return NextResponse.json(
        { error: 'Invalid export type. Use contacts, conversations, broadcasts, orders, deals, or leaderboard.' },
        { status: 400 },
      );
    }

    let csv = '';

    if (type === 'contacts') {
      let q = supabase
        .from('contacts')
        .select('id, name, phone, email, company, lead_temperature, lead_score, lead_source, ad_headline, created_at')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(5000);
      if (from) q = q.gte('created_at', from);
      if (to) q = q.lte('created_at', to);
      const { data, error } = await q;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      csv = rowsToCsv(
        ['ID', 'Name', 'Phone', 'Email', 'Company', 'Lead Temp', 'Lead Score', 'Lead Source', 'Ad Headline', 'Created At'],
        (data ?? []).map((r) => [
          r.id,
          r.name,
          r.phone,
          r.email,
          r.company,
          r.lead_temperature,
          r.lead_score,
          r.lead_source,
          r.ad_headline,
          r.created_at,
        ]),
      );
    } else if (type === 'conversations') {
      let q = supabase
        .from('conversations')
        .select('id, status, lead_source, ad_source_id, ad_headline, lead_temperature, lead_score, csat_score, sla_breached, first_inbound_at, first_agent_reply_at, created_at, contact:contacts(name, phone)')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(5000);
      if (from) q = q.gte('created_at', from);
      if (to) q = q.lte('created_at', to);
      if (whatsappConfigId) q = q.eq('whatsapp_config_id', whatsappConfigId);
      const { data, error } = await q;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      csv = rowsToCsv(
        ['ID', 'Contact', 'Phone', 'Status', 'Lead Source', 'Ad ID', 'Ad Headline', 'Lead Temp', 'Lead Score', 'CSAT', 'SLA Breached', 'First Inbound', 'First Reply', 'Created At'],
        (data ?? []).map((r) => {
          const contact = Array.isArray(r.contact) ? r.contact[0] : r.contact;
          return [
            r.id,
            (contact as { name?: string | null } | null)?.name ?? '',
            (contact as { phone?: string | null } | null)?.phone ?? '',
            r.status,
            r.lead_source,
            r.ad_source_id,
            r.ad_headline,
            r.lead_temperature,
            r.lead_score,
            r.csat_score,
            r.sla_breached ? 'yes' : 'no',
            r.first_inbound_at,
            r.first_agent_reply_at,
            r.created_at,
          ];
        }),
      );
    } else if (type === 'broadcasts') {
      let q = supabase
        .from('broadcasts')
        .select('id, name, template_name, status, total_recipients, sent_count, delivered_count, read_count, replied_count, failed_count, ab_test_enabled, ab_winner_variant, scheduled_for, created_at')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(2000);
      if (from) q = q.gte('created_at', from);
      if (to) q = q.lte('created_at', to);
      if (whatsappConfigId) q = q.eq('whatsapp_config_id', whatsappConfigId);
      const { data, error } = await q;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      csv = rowsToCsv(
        ['ID', 'Name', 'Template', 'Status', 'Total', 'Sent', 'Delivered', 'Read', 'Replied', 'Failed', 'A/B Enabled', 'A/B Winner', 'Scheduled For', 'Created At'],
        (data ?? []).map((r) => [
          r.id,
          r.name,
          r.template_name,
          r.status,
          r.total_recipients,
          r.sent_count,
          r.delivered_count,
          r.read_count,
          r.replied_count,
          r.failed_count,
          r.ab_test_enabled ? 'yes' : 'no',
          r.ab_winner_variant,
          r.scheduled_for,
          r.created_at,
        ]),
      );
    } else if (type === 'orders') {
      let q = supabase
        .from('orders')
        .select('id, order_number, status, currency, subtotal, tax_amount, discount_amount, total_amount, created_at, contact:contacts(name, phone)')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(5000);
      if (from) q = q.gte('created_at', from);
      if (to) q = q.lte('created_at', to);
      if (whatsappConfigId) q = q.eq('whatsapp_config_id', whatsappConfigId);
      const { data, error } = await q;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      csv = rowsToCsv(
        ['ID', 'Order Number', 'Contact', 'Phone', 'Status', 'Currency', 'Subtotal', 'Tax', 'Discount', 'Total', 'Created At'],
        (data ?? []).map((r) => {
          const contact = Array.isArray(r.contact) ? r.contact[0] : r.contact;
          return [
            r.id,
            r.order_number,
            (contact as { name?: string | null } | null)?.name ?? '',
            (contact as { phone?: string | null } | null)?.phone ?? '',
            r.status,
            r.currency,
            r.subtotal,
            r.tax_amount,
            r.discount_amount,
            r.total_amount,
            r.created_at,
          ];
        }),
      );
    } else if (type === 'deals') {
      let q = supabase
        .from('deals')
        .select('id, title, status, value, currency, expected_close_date, created_at, updated_at, contact:contacts(name, phone)')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(5000);
      if (from) q = q.gte('created_at', from);
      if (to) q = q.lte('created_at', to);
      const { data, error } = await q;
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      csv = rowsToCsv(
        ['ID', 'Title', 'Contact', 'Phone', 'Status', 'Value', 'Currency', 'Expected Close', 'Created At', 'Updated At'],
        (data ?? []).map((r) => {
          const contact = Array.isArray(r.contact) ? r.contact[0] : r.contact;
          return [
            r.id,
            r.title,
            (contact as { name?: string | null } | null)?.name ?? '',
            (contact as { phone?: string | null } | null)?.phone ?? '',
            r.status,
            r.value,
            r.currency,
            r.expected_close_date,
            r.created_at,
            r.updated_at,
          ];
        }),
      );
    } else if (type === 'leaderboard') {
      let convQuery = supabase
        .from('conversations')
        .select('id, assigned_agent_id, status, first_inbound_at, first_agent_reply_at, sla_breached, csat_score')
        .eq('account_id', accountId);
      if (from) convQuery = convQuery.gte('created_at', from);
      if (to) convQuery = convQuery.lte('created_at', to);
      if (whatsappConfigId) convQuery = convQuery.eq('whatsapp_config_id', whatsappConfigId);

      let dealQuery = supabase
        .from('deals')
        .select('user_id, status, value')
        .eq('account_id', accountId);
      if (from) dealQuery = dealQuery.gte('updated_at', from);
      if (to) dealQuery = dealQuery.lte('updated_at', to);

      const [{ data: profiles }, { data: convs }, { data: deals }] = await Promise.all([
        supabase.from('profiles').select('user_id, full_name, email, account_role').eq('account_id', accountId),
        convQuery,
        dealQuery,
      ]);

      const rows = computeAgentLeaderboard({
        members: (profiles ?? []).map((p) => ({
          user_id: p.user_id as string,
          full_name: (p.full_name as string | null) ?? null,
          email: (p.email as string | null) ?? null,
          role: (p.account_role as string | null) ?? null,
        })),
        conversations: (convs ?? []).map((c) => ({
          ...c,
          assigned_to: (c.assigned_agent_id as string | null) ?? null,
        })),
        deals: (deals ?? []).map((d) => ({
          owner_id: (d.user_id as string | null) ?? null,
          status: (d.status as string | null) ?? null,
          value: d.value as number | null,
        })),
      });

      csv = rowsToCsv(
        ['Agent', 'Email', 'Role', 'Chats Handled', 'Resolved', 'Avg First Response (min)', 'Avg CSAT', 'SLA Breaches', 'Deals Won', 'Won Revenue'],
        rows.map((r) => [
          r.name,
          r.email ?? '',
          r.role ?? '',
          r.chatsHandled,
          r.resolvedCount,
          r.avgFirstResponseMinutes ?? '',
          r.avgCsat ?? '',
          r.slaBreaches,
          r.dealsWon,
          r.wonRevenue,
        ]),
      );
    }

    const stamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="raas-api-${type}-${stamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
