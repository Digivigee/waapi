import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; enrollmentId: string }> },
) {
  try {
    const { id, enrollmentId } = await context.params;
    const { supabase, accountId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as { status?: string } | null;

    if (body?.status !== 'cancelled' && body?.status !== 'active') {
      return NextResponse.json({ error: "status must be 'cancelled' or 'active'" }, { status: 400 });
    }

    const patch =
      body.status === 'cancelled'
        ? { status: 'cancelled', next_send_at: null, completed_at: new Date().toISOString() }
        : { status: 'active', completed_at: null };

    const { data, error } = await supabase
      .from('drip_enrollments')
      .update(patch)
      .eq('id', enrollmentId)
      .eq('campaign_id', id)
      .eq('account_id', accountId)
      .select('*')
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Enrollment not found' }, { status: 404 });
    return NextResponse.json({ enrollment: data });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
