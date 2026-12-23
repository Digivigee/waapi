import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (typeof body.scheduled_for === 'string') {
      const dt = new Date(body.scheduled_for);
      if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
        return NextResponse.json(
          { error: 'scheduled_for must be a valid future ISO timestamp' },
          { status: 400 },
        );
      }
      patch.scheduled_for = dt.toISOString();
    }

    if (typeof body.body === 'string') {
      const trimmed = body.body.trim();
      if (!trimmed) {
        return NextResponse.json({ error: 'body cannot be empty' }, { status: 400 });
      }
      patch.body = trimmed;
    }

    if (body.status === 'cancelled') {
      patch.status = 'cancelled';
    }

    const { data: updated, error } = await supabase
      .from('scheduled_messages')
      .update(patch)
      .eq('id', id)
      .eq('account_id', accountId)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!updated) {
      return NextResponse.json(
        { error: 'Pending scheduled message not found' },
        { status: 404 },
      );
    }

    return NextResponse.json({ scheduledMessage: updated });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('agent');

    const { data: cancelled, error } = await supabase
      .from('scheduled_messages')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('account_id', accountId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!cancelled) {
      return NextResponse.json(
        { error: 'Pending scheduled message not found' },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, id: cancelled.id });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
