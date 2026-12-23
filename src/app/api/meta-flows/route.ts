import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const whatsappConfigId = url.searchParams.get('whatsappConfigId')?.trim() || null;

    let query = supabase
      .from('meta_whatsapp_flows')
      .select('*, whatsapp_config:whatsapp_config(id, label, display_phone_number, waba_id)')
      .eq('account_id', accountId)
      .order('last_synced_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (whatsappConfigId) {
      query = query.eq('whatsapp_config_id', whatsappConfigId);
    }

    const [{ data: flows, error }, { data: submissions }] = await Promise.all([
      query,
      supabase
        .from('meta_flow_submissions')
        .select('flow_id, meta_flow_id')
        .eq('account_id', accountId),
    ]);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const countByFlowId = new Map<string, number>();
    const countByMetaId = new Map<string, number>();
    for (const s of submissions ?? []) {
      if (s.flow_id) {
        const fid = s.flow_id as string;
        countByFlowId.set(fid, (countByFlowId.get(fid) ?? 0) + 1);
      }
      if (s.meta_flow_id) {
        const mid = s.meta_flow_id as string;
        countByMetaId.set(mid, (countByMetaId.get(mid) ?? 0) + 1);
      }
    }

    const enriched = (flows ?? []).map((f) => ({
      ...f,
      submission_count:
        countByFlowId.get(f.id as string) ??
        countByMetaId.get(f.meta_flow_id as string) ??
        0,
    }));

    return NextResponse.json({ flows: enriched });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to list Meta flows' },
      { status: 500 },
    );
  }
}
