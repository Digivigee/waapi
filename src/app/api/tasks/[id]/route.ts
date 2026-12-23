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

    if (typeof body.title === 'string' && body.title.trim()) {
      patch.title = body.title.trim();
    }
    if ('notes' in body) {
      patch.notes = typeof body.notes === 'string' ? body.notes.trim() || null : null;
    }
    if (body.priority === 'low' || body.priority === 'medium' || body.priority === 'high') {
      patch.priority = body.priority;
    }
    if (typeof body.due_at === 'string') {
      const dt = new Date(body.due_at);
      if (Number.isNaN(dt.getTime())) {
        return NextResponse.json({ error: 'Invalid due_at timestamp' }, { status: 400 });
      }
      patch.due_at = dt.toISOString();
      patch.reminder_sent_at = null;
    }
    if (body.status === 'pending' || body.status === 'completed' || body.status === 'cancelled') {
      patch.status = body.status;
      patch.completed_at = body.status === 'completed' ? new Date().toISOString() : null;
    }
    if ('assigned_to' in body) {
      patch.assigned_to =
        typeof body.assigned_to === 'string' && body.assigned_to.trim()
          ? body.assigned_to.trim()
          : null;
    }

    const { data, error } = await supabase
      .from('follow_up_tasks')
      .update(patch)
      .eq('id', id)
      .eq('account_id', accountId)
      .select('*, contact:contacts(id, name, phone), deal:deals(id, title)')
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    return NextResponse.json({ task: data });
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
    const { error } = await supabase
      .from('follow_up_tasks')
      .delete()
      .eq('id', id)
      .eq('account_id', accountId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
