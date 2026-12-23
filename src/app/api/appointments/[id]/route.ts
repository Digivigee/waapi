import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { syncAppointmentToGoogleCalendar } from '@/lib/integrations/server';

const VALID_STATUSES = new Set(['scheduled', 'confirmed', 'completed', 'cancelled', 'no_show']);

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
    if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim();
    if ('notes' in body) patch.notes = typeof body.notes === 'string' ? body.notes.trim() || null : null;
    if (typeof body.start_at === 'string') patch.start_at = body.start_at;
    if (typeof body.end_at === 'string') patch.end_at = body.end_at;
    if (typeof body.status === 'string' && VALID_STATUSES.has(body.status)) {
      patch.status = body.status;
    }

    const { data, error } = await supabase
      .from('appointments')
      .update(patch)
      .eq('id', id)
      .eq('account_id', accountId)
      .select('*, contact:contacts(id, name, phone)')
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });

    await syncAppointmentToGoogleCalendar({
      db: supabase,
      accountId,
      action: data.status === 'cancelled' ? 'delete' : 'update',
      appointment: {
        id: data.id as string,
        title: data.title as string,
        notes: (data.notes as string | null) ?? null,
        start_at: data.start_at as string,
        end_at: data.end_at as string,
        google_event_id: (data.google_event_id as string | null) ?? null,
      },
    });

    return NextResponse.json({ appointment: data });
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

    const { data: existing } = await supabase
      .from('appointments')
      .select('id, title, start_at, end_at, google_event_id')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (existing?.google_event_id) {
      await syncAppointmentToGoogleCalendar({
        db: supabase,
        accountId,
        action: 'delete',
        appointment: {
          id: existing.id as string,
          title: existing.title as string,
          start_at: existing.start_at as string,
          end_at: existing.end_at as string,
          google_event_id: existing.google_event_id as string,
        },
      });
    }

    const { error } = await supabase
      .from('appointments')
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
