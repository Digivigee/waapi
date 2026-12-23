import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');

    const { data: flow } = await supabase
      .from('meta_whatsapp_flows')
      .select('id, meta_flow_id, name, status')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (!flow) {
      return NextResponse.json({ error: 'Meta flow not found' }, { status: 404 });
    }

    const { data: submissions, error } = await supabase
      .from('meta_flow_submissions')
      .select('*, contact:contacts(id, name, phone)')
      .eq('account_id', accountId)
      .or(`flow_id.eq.${flow.id},meta_flow_id.eq.${flow.meta_flow_id}`)
      .order('submitted_at', { ascending: false })
      .limit(200);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      flow,
      submissions: submissions ?? [],
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load flow submissions' },
      { status: 500 },
    );
  }
}
