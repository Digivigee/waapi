import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { computeCtwaRoi } from '@/lib/analytics/phase6';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const from = url.searchParams.get('from')?.trim() || null;
    const to = url.searchParams.get('to')?.trim() || null;
    const whatsappConfigId = url.searchParams.get('whatsappConfigId')?.trim() || null;

    let convQuery = supabase
      .from('conversations')
      .select('id, contact_id, whatsapp_config_id, lead_source, ad_source_id, ad_headline, lead_temperature, created_at')
      .eq('account_id', accountId)
      .or('lead_source.eq.ctwa_ad,ad_source_id.not.is.null');

    if (from) convQuery = convQuery.gte('created_at', from);
    if (to) convQuery = convQuery.lte('created_at', to);
    if (whatsappConfigId) convQuery = convQuery.eq('whatsapp_config_id', whatsappConfigId);

    const [{ data: conversations, error: convErr }, { data: deals, error: dealErr }] =
      await Promise.all([
        convQuery,
        supabase
          .from('deals')
          .select('conversation_id, contact_id, status, value')
          .eq('account_id', accountId),
      ]);

    if (convErr) return NextResponse.json({ error: convErr.message }, { status: 500 });
    if (dealErr) return NextResponse.json({ error: dealErr.message }, { status: 500 });

    const ads = computeCtwaRoi(conversations ?? [], deals ?? []);
    const totals = ads.reduce(
      (acc, row) => ({
        leads: acc.leads + row.leadsCount,
        hotLeads: acc.hotLeads + row.hotLeads,
        dealsWon: acc.dealsWon + row.wonDeals,
        wonRevenue: Math.round((acc.wonRevenue + row.wonRevenue) * 100) / 100,
      }),
      { leads: 0, hotLeads: 0, dealsWon: 0, wonRevenue: 0 },
    );

    return NextResponse.json({ ads, totals });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
