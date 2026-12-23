import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { sanitizeWaPhone } from '@/lib/analytics/phase6';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');
    const { data, error } = await supabase
      .from('whatsapp_widgets')
      .select('*, whatsapp_config:whatsapp_config(id, label, display_phone_number)')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Widget not found' }, { status: 404 });
    return NextResponse.json({ widget: data });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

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
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if (typeof body.phone_number === 'string' && sanitizeWaPhone(body.phone_number)) {
      patch.phone_number = body.phone_number.trim();
    }
    if ('whatsapp_config_id' in body) {
      patch.whatsapp_config_id =
        typeof body.whatsapp_config_id === 'string' && body.whatsapp_config_id.trim()
          ? body.whatsapp_config_id.trim()
          : null;
    }
    if (typeof body.prefilled_message === 'string') patch.prefilled_message = body.prefilled_message.trim();
    if (typeof body.greeting_text === 'string') patch.greeting_text = body.greeting_text.trim();
    if (typeof body.button_text === 'string') patch.button_text = body.button_text.trim();
    if (typeof body.primary_color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(body.primary_color.trim())) {
      patch.primary_color = body.primary_color.trim();
    }
    if (body.position === 'bottom-left' || body.position === 'bottom-right') {
      patch.position = body.position;
    }
    if (typeof body.is_active === 'boolean') patch.is_active = body.is_active;

    const { data, error } = await supabase
      .from('whatsapp_widgets')
      .update(patch)
      .eq('id', id)
      .eq('account_id', accountId)
      .select('*, whatsapp_config:whatsapp_config(id, label, display_phone_number)')
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Widget not found' }, { status: 404 });
    return NextResponse.json({ widget: data });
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
      .from('whatsapp_widgets')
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
