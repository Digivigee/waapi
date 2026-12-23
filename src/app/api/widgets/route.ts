import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { generateWidgetSlug, sanitizeWaPhone } from '@/lib/analytics/phase6';

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const { data, error } = await supabase
      .from('whatsapp_widgets')
      .select('*, whatsapp_config:whatsapp_config(id, label, display_phone_number)')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ widgets: data ?? [] });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const rawPhone = typeof body.phone_number === 'string' ? body.phone_number.trim() : '';
    const phoneDigits = sanitizeWaPhone(rawPhone);
    if (!name || !phoneDigits) {
      return NextResponse.json(
        { error: 'name and a valid phone_number are required' },
        { status: 400 },
      );
    }

    let slug =
      typeof body.slug === 'string' && body.slug.trim()
        ? generateWidgetSlug(body.slug.trim(), '')
        : generateWidgetSlug(name);

    // Retry once on rare slug collision
    const { data: exists } = await supabase
      .from('whatsapp_widgets')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();
    if (exists) {
      slug = generateWidgetSlug(name);
    }

    const position = body.position === 'bottom-left' ? 'bottom-left' : 'bottom-right';
    const primaryColor =
      typeof body.primary_color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(body.primary_color.trim())
        ? body.primary_color.trim()
        : '#25D366';

    const { data, error } = await supabase
      .from('whatsapp_widgets')
      .insert({
        account_id: accountId,
        whatsapp_config_id:
          typeof body.whatsapp_config_id === 'string' && body.whatsapp_config_id.trim()
            ? body.whatsapp_config_id.trim()
            : null,
        slug,
        name,
        phone_number: rawPhone,
        prefilled_message:
          typeof body.prefilled_message === 'string'
            ? body.prefilled_message.trim()
            : 'Hi! I would like to know more.',
        greeting_text:
          typeof body.greeting_text === 'string'
            ? body.greeting_text.trim()
            : 'Chat with us on WhatsApp',
        button_text:
          typeof body.button_text === 'string'
            ? body.button_text.trim()
            : 'Chat on WhatsApp',
        primary_color: primaryColor,
        position,
        is_active: body.is_active !== false,
      })
      .select('*, whatsapp_config:whatsapp_config(id, label, display_phone_number)')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ widget: data }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
