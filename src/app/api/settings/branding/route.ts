import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { isValidCustomDomain, isValidHexColor } from '@/lib/platform/phase7';

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const { data, error } = await supabase
      .from('account_branding')
      .select('*')
      .eq('account_id', accountId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({
      branding: data ?? {
        account_id: accountId,
        brand_name: null,
        logo_light_url: null,
        logo_dark_url: null,
        primary_color: null,
        custom_domain: null,
        support_email: null,
        hide_powered_by: false,
        billing_legal_name: null,
        billing_gstin: null,
        billing_state: null,
      },
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const clean = (v: unknown): string | null => {
      if (typeof v !== 'string') return null;
      const t = v.trim();
      return t.length > 0 ? t : null;
    };

    const primaryColor = clean(body.primary_color);
    if (!isValidHexColor(primaryColor)) {
      return NextResponse.json(
        { error: 'primary_color must be a valid 6-digit hex color (e.g. #10B981)' },
        { status: 400 },
      );
    }

    const customDomain = clean(body.custom_domain)?.toLowerCase() ?? null;
    if (!isValidCustomDomain(customDomain)) {
      return NextResponse.json(
        { error: 'custom_domain must be a valid domain name (e.g. crm.yourcompany.com)' },
        { status: 400 },
      );
    }

    const row = {
      account_id: accountId,
      brand_name: clean(body.brand_name),
      logo_light_url: clean(body.logo_light_url),
      logo_dark_url: clean(body.logo_dark_url),
      primary_color: primaryColor,
      custom_domain: customDomain,
      support_email: clean(body.support_email),
      hide_powered_by: Boolean(body.hide_powered_by),
      billing_legal_name: clean(body.billing_legal_name),
      billing_gstin: clean(body.billing_gstin)?.toUpperCase() ?? null,
      billing_state: clean(body.billing_state),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('account_branding')
      .upsert(row, { onConflict: 'account_id' })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'That custom domain is already claimed by another workspace' },
          { status: 409 },
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ branding: data });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
