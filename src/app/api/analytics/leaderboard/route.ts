import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { computeAgentLeaderboard } from '@/lib/analytics/phase6';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const from = url.searchParams.get('from')?.trim() || null;
    const to = url.searchParams.get('to')?.trim() || null;
    const whatsappConfigId = url.searchParams.get('whatsappConfigId')?.trim() || null;

    let convQuery = supabase
      .from('conversations')
      .select('id, assigned_agent_id, status, first_inbound_at, first_agent_reply_at, sla_breached, csat_score, whatsapp_config_id, created_at')
      .eq('account_id', accountId);

    if (from) convQuery = convQuery.gte('created_at', from);
    if (to) convQuery = convQuery.lte('created_at', to);
    if (whatsappConfigId) convQuery = convQuery.eq('whatsapp_config_id', whatsappConfigId);

    let dealQuery = supabase
      .from('deals')
      .select('user_id, status, value, created_at, updated_at')
      .eq('account_id', accountId);

    if (from) dealQuery = dealQuery.gte('updated_at', from);
    if (to) dealQuery = dealQuery.lte('updated_at', to);

    const [{ data: profiles, error: pErr }, { data: conversations, error: cErr }, { data: deals, error: dErr }] =
      await Promise.all([
        supabase
          .from('profiles')
          .select('user_id, full_name, email, account_role')
          .eq('account_id', accountId),
        convQuery,
        dealQuery,
      ]);

    if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });
    if (cErr) return NextResponse.json({ error: cErr.message }, { status: 500 });
    if (dErr) return NextResponse.json({ error: dErr.message }, { status: 500 });

    const leaderboard = computeAgentLeaderboard({
      members: (profiles ?? []).map((p) => ({
        user_id: p.user_id as string,
        full_name: (p.full_name as string | null) ?? null,
        email: (p.email as string | null) ?? null,
        role: (p.account_role as string | null) ?? null,
      })),
      conversations: (conversations ?? []).map((c) => ({
        ...c,
        assigned_to: (c.assigned_agent_id as string | null) ?? null,
      })),
      deals: (deals ?? []).map((d) => ({
        owner_id: (d.user_id as string | null) ?? null,
        status: (d.status as string | null) ?? null,
        value: d.value as number | null,
      })),
    });

    return NextResponse.json({ leaderboard });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
