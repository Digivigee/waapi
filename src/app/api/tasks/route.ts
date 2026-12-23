import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { filterTasksByDue, type TaskDueFilterable } from '@/lib/commerce/pricing';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const due = (url.searchParams.get('due') || 'all') as
      | 'all'
      | 'overdue'
      | 'today'
      | 'upcoming'
      | 'completed';
    const status = url.searchParams.get('status');
    const assignedTo = url.searchParams.get('assignedTo');
    const contactId = url.searchParams.get('contactId');
    const dealId = url.searchParams.get('dealId');

    let query = supabase
      .from('follow_up_tasks')
      .select('*, contact:contacts(id, name, phone), deal:deals(id, title)')
      .eq('account_id', accountId)
      .order('due_at', { ascending: true })
      .limit(250);

    if (status && ['pending', 'completed', 'cancelled'].includes(status)) {
      query = query.eq('status', status);
    }
    if (assignedTo) query = query.eq('assigned_to', assignedTo);
    if (contactId) query = query.eq('contact_id', contactId);
    if (dealId) query = query.eq('deal_id', dealId);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const rows = (data ?? []) as Array<TaskDueFilterable & Record<string, unknown>>;
    const filtered = ['overdue', 'today', 'upcoming', 'completed'].includes(due)
      ? filterTasksByDue(rows, due)
      : rows;

    return NextResponse.json({ tasks: filtered });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return NextResponse.json({ error: 'Task title is required' }, { status: 400 });
    }

    const dueRaw = typeof body.due_at === 'string' ? body.due_at.trim() : '';
    const dueDate = new Date(dueRaw);
    if (!dueRaw || Number.isNaN(dueDate.getTime())) {
      return NextResponse.json({ error: 'A valid due_at timestamp is required' }, { status: 400 });
    }

    const priority =
      body.priority === 'low' || body.priority === 'high' ? body.priority : 'medium';

    const { data, error } = await supabase
      .from('follow_up_tasks')
      .insert({
        account_id: accountId,
        contact_id:
          typeof body.contact_id === 'string' && body.contact_id.trim()
            ? body.contact_id.trim()
            : null,
        deal_id:
          typeof body.deal_id === 'string' && body.deal_id.trim() ? body.deal_id.trim() : null,
        conversation_id:
          typeof body.conversation_id === 'string' && body.conversation_id.trim()
            ? body.conversation_id.trim()
            : null,
        assigned_to:
          typeof body.assigned_to === 'string' && body.assigned_to.trim()
            ? body.assigned_to.trim()
            : userId,
        created_by: userId,
        title,
        notes: typeof body.notes === 'string' ? body.notes.trim() || null : null,
        priority,
        due_at: dueDate.toISOString(),
        status: 'pending',
      })
      .select('*, contact:contacts(id, name, phone), deal:deals(id, title)')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ task: data }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
