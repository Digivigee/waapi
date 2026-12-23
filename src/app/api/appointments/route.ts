import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { hasAppointmentOverlap } from '@/lib/integrations/phase8';
import { syncAppointmentToGoogleCalendar } from '@/lib/integrations/server';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const status = url.searchParams.get('status')?.trim() || null;
    const from = url.searchParams.get('from')?.trim() || null;
    const to = url.searchParams.get('to')?.trim() || null;

    let query = supabase
      .from('appointments')
      .select('*, contact:contacts(id, name, phone)')
      .eq('account_id', accountId)
      .order('start_at', { ascending: true })
      .limit(200);

    if (status && status !== 'all') query = query.eq('status', status);
    if (from) query = query.gte('start_at', from);
    if (to) query = query.lte('start_at', to);

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ appointments: data ?? [] });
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
    const startAt = typeof body.start_at === 'string' ? body.start_at : '';
    const endAt = typeof body.end_at === 'string' ? body.end_at : '';
    if (!title || !startAt || !endAt) {
      return NextResponse.json({ error: 'title, start_at, and end_at are required' }, { status: 400 });
    }
    if (new Date(endAt).getTime() <= new Date(startAt).getTime()) {
      return NextResponse.json({ error: 'end_at must be after start_at' }, { status: 400 });
    }

    const assignedTo =
      typeof body.assigned_to === 'string' && body.assigned_to.trim()
        ? body.assigned_to.trim()
        : userId;

    // Conflict check for overlapping slots on the same assignee
    const { data: existing } = await supabase
      .from('appointments')
      .select('id, start_at, end_at, status, assigned_to')
      .eq('account_id', accountId)
      .in('status', ['scheduled', 'confirmed']);

    if (
      hasAppointmentOverlap(
        { start_at: startAt, end_at: endAt, assigned_to: assignedTo },
        existing ?? [],
      ) &&
      !body.allow_overlap
    ) {
      return NextResponse.json(
        { error: 'This time slot overlaps with an existing appointment for the selected assignee.' },
        { status: 409 },
      );
    }

    const { data: created, error } = await supabase
      .from('appointments')
      .insert({
        account_id: accountId,
        whatsapp_config_id:
          typeof body.whatsapp_config_id === 'string' && body.whatsapp_config_id.trim()
            ? body.whatsapp_config_id.trim()
            : null,
        contact_id:
          typeof body.contact_id === 'string' && body.contact_id.trim()
            ? body.contact_id.trim()
            : null,
        conversation_id:
          typeof body.conversation_id === 'string' && body.conversation_id.trim()
            ? body.conversation_id.trim()
            : null,
        assigned_to: assignedTo,
        title,
        notes: typeof body.notes === 'string' ? body.notes.trim() || null : null,
        start_at: startAt,
        end_at: endAt,
        status: 'scheduled',
      })
      .select('*, contact:contacts(id, name, phone)')
      .single();

    if (error || !created) {
      return NextResponse.json({ error: error?.message ?? 'Failed to create appointment' }, { status: 500 });
    }

    // Optional Google Calendar sync (no-ops cleanly if unconfigured)
    const googleEventId = await syncAppointmentToGoogleCalendar({
      db: supabase,
      accountId,
      action: 'create',
      appointment: {
        id: created.id as string,
        title: created.title as string,
        notes: (created.notes as string | null) ?? null,
        start_at: created.start_at as string,
        end_at: created.end_at as string,
      },
    });
    if (googleEventId) {
      await supabase
        .from('appointments')
        .update({ google_event_id: googleEventId })
        .eq('id', created.id);
      created.google_event_id = googleEventId;
    }

    return NextResponse.json({ appointment: created }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
