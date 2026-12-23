import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { isValidProvider } from '@/lib/integrations/phase8';
import { encryptCredentials, getAccountIntegration, isConfiguredSummary } from '@/lib/integrations/server';

export async function GET(
  _request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');

    if (provider === 'all') {
      const { data, error } = await supabase
        .from('account_integrations')
        .select('id, provider, is_enabled, config, credentials_encrypted, updated_at')
        .eq('account_id', accountId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const items = (data ?? []).map((row) => ({
        id: row.id,
        provider: row.provider,
        updated_at: row.updated_at,
        ...isConfiguredSummary(row),
      }));
      return NextResponse.json({ integrations: items });
    }

    if (!isValidProvider(provider)) {
      return NextResponse.json({ error: 'Unknown integration provider' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('account_integrations')
      .select('id, provider, is_enabled, config, credentials_encrypted, updated_at')
      .eq('account_id', accountId)
      .eq('provider', provider)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    if (!data) {
      return NextResponse.json({
        provider,
        isEnabled: false,
        hasCredentials: false,
        config: {},
      });
    }

    return NextResponse.json({
      id: data.id,
      provider: data.provider,
      updated_at: data.updated_at,
      ...isConfiguredSummary(data),
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await context.params;
    if (!isValidProvider(provider)) {
      return NextResponse.json({ error: 'Unknown integration provider' }, { status: 400 });
    }

    const { supabase, accountId } = await requireRole('admin');
    const body = (await request.json().catch(() => null)) as {
      isEnabled?: boolean;
      config?: Record<string, unknown>;
      credentials?: Record<string, string>;
    } | null;

    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const existing = await getAccountIntegration(supabase, accountId, provider);
    const mergedConfig = {
      ...(existing?.config ?? {}),
      ...(body.config && typeof body.config === 'object' ? body.config : {}),
    };

    let credentialsEncrypted: string | null = null;
    const { data: existingRow } = await supabase
      .from('account_integrations')
      .select('credentials_encrypted')
      .eq('account_id', accountId)
      .eq('provider', provider)
      .maybeSingle();
    credentialsEncrypted = (existingRow?.credentials_encrypted as string | null) ?? null;

    if (body.credentials && typeof body.credentials === 'object') {
      const mergedCreds: Record<string, string> = { ...(existing?.credentials ?? {}) };
      for (const [k, v] of Object.entries(body.credentials)) {
        if (typeof v === 'string' && v.trim().length > 0) {
          mergedCreds[k] = v.trim();
        }
      }
      if (Object.keys(mergedCreds).length > 0) {
        credentialsEncrypted = encryptCredentials(mergedCreds);
      }
    }

    const { data, error } = await supabase
      .from('account_integrations')
      .upsert(
        {
          account_id: accountId,
          provider,
          is_enabled: typeof body.isEnabled === 'boolean' ? body.isEnabled : (existing?.isEnabled ?? true),
          config: mergedConfig,
          credentials_encrypted: credentialsEncrypted,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'account_id,provider' },
      )
      .select('id, provider, is_enabled, config, credentials_encrypted, updated_at')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({
      id: data.id,
      provider: data.provider,
      updated_at: data.updated_at,
      ...isConfiguredSummary(data),
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider } = await context.params;
    if (!isValidProvider(provider)) {
      return NextResponse.json({ error: 'Unknown integration provider' }, { status: 400 });
    }
    const { supabase, accountId } = await requireRole('admin');
    const { error } = await supabase
      .from('account_integrations')
      .delete()
      .eq('account_id', accountId)
      .eq('provider', provider);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
