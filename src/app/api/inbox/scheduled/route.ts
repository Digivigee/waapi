import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { validateScheduledMessageInput } from '@/lib/inbox/productivity';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const conversationId = url.searchParams.get('conversationId') || url.searchParams.get('conversation_id');
    const status = url.searchParams.get('status');

    let query = supabase
      .from('scheduled_messages')
      .select('*')
      .eq('account_id', accountId)
      .order('scheduled_for', { ascending: true })
      .limit(100);

    if (conversationId) {
      query = query.eq('conversation_id', conversationId);
    }
    if (status && ['pending', 'sent', 'failed', 'cancelled'].includes(status)) {
      query = query.eq('status', status);
    }

    const { data, error } = await query;
    if (error) {
      console.error('[GET /api/inbox/scheduled] error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ scheduledMessages: data ?? [] });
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

    const validated = validateScheduledMessageInput(body);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const { data: conv, error: convErr } = await supabase
      .from('conversations')
      .select('id, whatsapp_config_id')
      .eq('id', validated.value.conversation_id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (convErr || !conv) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const configId = validated.value.whatsapp_config_id ?? (conv.whatsapp_config_id as string | null) ?? null;

    const { data: created, error } = await supabase
      .from('scheduled_messages')
      .insert({
        account_id: accountId,
        conversation_id: conv.id,
        whatsapp_config_id: configId,
        created_by: userId,
        message_type: validated.value.message_type,
        body: validated.value.body,
        template_name: validated.value.template_name,
        template_language: validated.value.template_language,
        template_params: validated.value.template_params,
        scheduled_for: validated.value.scheduled_for,
        status: 'pending',
      })
      .select('*')
      .single();

    if (error) {
      console.error('[POST /api/inbox/scheduled] error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ scheduledMessage: created }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
