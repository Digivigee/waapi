import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { buildWaMeUrl } from '@/lib/analytics/phase6';

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  if (!slug || slug.length > 100) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const admin = supabaseAdmin();
  const { data: widget } = await admin
    .from('whatsapp_widgets')
    .select('id, phone_number, prefilled_message, is_active')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (!widget || !widget.phone_number) {
    return NextResponse.json({ error: 'WhatsApp link not found or inactive' }, { status: 404 });
  }

  // Atomic increment via service_role-only RPC; never exposes account data.
  await admin.rpc('increment_widget_click', { p_widget_id: widget.id });

  const targetUrl = buildWaMeUrl(widget.phone_number as string, widget.prefilled_message as string | null);
  return NextResponse.redirect(targetUrl, 302);
}
