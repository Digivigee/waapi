import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { encrypt } from '@/lib/whatsapp/encryption';

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin');
    const appId = process.env.META_APP_ID?.trim() || '';
    const appSecret = (process.env.META_APP_SECRET ?? '').split(',')[0]?.trim() || '';
    const configId = process.env.NEXT_PUBLIC_META_EMBEDDED_CONFIG_ID?.trim() || '';

    if (!configId || !appId || !appSecret) {
      return NextResponse.json(
        {
          error:
            'Meta Embedded Signup is not configured. Set NEXT_PUBLIC_META_EMBEDDED_CONFIG_ID, META_APP_ID, and META_APP_SECRET.',
        },
        { status: 400 },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      code?: string;
      wabaId?: string;
      phoneNumberId?: string;
      label?: string;
    } | null;

    const code = body?.code?.trim() ?? '';
    if (!code) {
      return NextResponse.json({ error: 'OAuth authorization code is required' }, { status: 400 });
    }

    // Exchange authorization code for access token
    const tokenRes = await fetch(
      `https://graph.facebook.com/v21.0/oauth/access_token?client_id=${encodeURIComponent(appId)}&client_secret=${encodeURIComponent(appSecret)}&code=${encodeURIComponent(code)}`,
    );
    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      return NextResponse.json(
        { error: tokenJson.error?.message || 'Failed to exchange Meta OAuth code' },
        { status: 502 },
      );
    }

    const accessToken = tokenJson.access_token;
    const phoneNumberId = body?.phoneNumberId?.trim() || '';
    const wabaId = body?.wabaId?.trim() || '';

    if (!phoneNumberId || !wabaId) {
      return NextResponse.json(
        {
          success: true,
          requiresSelection: true,
          message: 'Token exchanged, please supply phoneNumberId and wabaId from the Embedded Signup callback.',
        },
        { status: 200 },
      );
    }

    // Fetch display phone number metadata
    let displayPhone: string | null = null;
    const infoRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (infoRes.ok) {
      const info = (await infoRes.json().catch(() => ({}))) as { display_phone_number?: string };
      displayPhone = info.display_phone_number ?? null;
    }

    const { count } = await supabase
      .from('whatsapp_config')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId);

    const { data: saved, error } = await supabase
      .from('whatsapp_config')
      .insert({
        account_id: accountId,
        user_id: userId,
        label: body?.label?.trim() || displayPhone || 'Meta Embedded Number',
        phone_number_id: phoneNumberId,
        waba_id: wabaId,
        display_phone_number: displayPhone,
        access_token: encrypt(accessToken),
        is_default: (count ?? 0) === 0,
        is_active: true,
      })
      .select('id, label, phone_number_id, waba_id, display_phone_number, is_default, is_active')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true, config: saved }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Embedded Signup exchange failed' },
      { status: 500 },
    );
  }
}
