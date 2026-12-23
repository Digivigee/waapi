import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { resolveMentionedMembers } from '@/lib/inbox/productivity';

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as {
      contact_id?: unknown;
      conversation_id?: unknown;
      note_text?: unknown;
    } | null;

    const contactId = typeof body?.contact_id === 'string' ? body.contact_id.trim() : '';
    const conversationId =
      typeof body?.conversation_id === 'string' && body.conversation_id.trim()
        ? body.conversation_id.trim()
        : null;
    const noteText = typeof body?.note_text === 'string' ? body.note_text.trim() : '';

    if (!contactId || !noteText) {
      return NextResponse.json(
        { error: 'contact_id and note_text are required' },
        { status: 400 },
      );
    }

    const { data: note, error: insertErr } = await supabase
      .from('contact_notes')
      .insert({
        contact_id: contactId,
        account_id: accountId,
        user_id: userId,
        note_text: noteText,
      })
      .select('*')
      .single();

    if (insertErr || !note) {
      return NextResponse.json(
        { error: insertErr?.message ?? 'Failed to save note' },
        { status: 500 },
      );
    }

    // Best-effort @mention notifications using service-role client (notifications
    // table has no client INSERT policy).
    let mentionedCount = 0;
    try {
      const admin = supabaseAdmin();
      const { data: members } = await admin
        .from('profiles')
        .select('user_id, full_name, email')
        .eq('account_id', accountId);

      const author = (members ?? []).find((m) => m.user_id === userId);
      const authorLabel = author?.full_name || author?.email || 'A teammate';

      const mentioned = resolveMentionedMembers(
        noteText,
        (members ?? []).map((m) => ({
          user_id: m.user_id as string,
          full_name: (m.full_name as string | null) ?? null,
          email: (m.email as string | null) ?? null,
        })),
        userId,
      );

      if (mentioned.length > 0) {
        const preview = noteText.length > 120 ? `${noteText.slice(0, 117)}...` : noteText;
        const rows = mentioned.map((m) => ({
          account_id: accountId,
          user_id: m.user_id,
          type: 'mention',
          conversation_id: conversationId,
          contact_id: contactId,
          actor_user_id: userId,
          title: `${authorLabel} mentioned you in a note`,
          body: preview,
        }));
        const { error: notifErr } = await admin.from('notifications').insert(rows);
        if (notifErr) {
          console.warn('[notes] mention notification insert failed:', notifErr.message);
        } else {
          mentionedCount = mentioned.length;
        }
      }
    } catch (err) {
      console.warn('[notes] mention dispatch error:', err instanceof Error ? err.message : err);
    }

    return NextResponse.json({ note, mentionedCount }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
