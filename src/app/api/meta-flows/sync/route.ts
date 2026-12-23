import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { decrypt } from '@/lib/whatsapp/encryption';
import { resolveWhatsAppConfig } from '@/lib/whatsapp/resolve-config';

const META_API_VERSION = 'v21.0';

interface MetaFlowApiRow {
  id?: string;
  name?: string;
  status?: string;
  categories?: string[];
  preview?: { preview_url?: string };
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const body = (await request.json().catch(() => ({}))) as {
      whatsappConfigId?: string | null;
      whatsapp_config_id?: string | null;
    };

    const configId = body.whatsappConfigId ?? body.whatsapp_config_id ?? null;
    const config = await resolveWhatsAppConfig(supabase, accountId, {
      configId,
      requireActive: !configId,
    });

    if (!config || !config.access_token || !config.waba_id) {
      return NextResponse.json(
        { error: 'Selected WhatsApp number is missing WABA ID or access token' },
        { status: 400 },
      );
    }

    const accessToken = decrypt(config.access_token);
    const url = `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(config.waba_id)}/flows?fields=id,name,status,categories,preview&limit=100`;

    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    const json = (await res.json().catch(() => ({}))) as {
      data?: MetaFlowApiRow[];
      error?: { message?: string };
    };

    if (!res.ok) {
      return NextResponse.json(
        { error: json.error?.message || `Meta API error (${res.status})` },
        { status: 502 },
      );
    }

    const nowIso = new Date().toISOString();
    const rows = (json.data ?? [])
      .filter((f) => Boolean(f.id && f.name))
      .map((f) => ({
        account_id: accountId,
        whatsapp_config_id: config.id,
        meta_flow_id: String(f.id),
        name: String(f.name),
        status: String(f.status || 'DRAFT'),
        categories: Array.isArray(f.categories) ? f.categories.map(String) : [],
        preview_url: f.preview?.preview_url ?? null,
        last_synced_at: nowIso,
      }));

    if (rows.length > 0) {
      const { error: upsertErr } = await supabase
        .from('meta_whatsapp_flows')
        .upsert(rows, { onConflict: 'account_id,meta_flow_id' });

      if (upsertErr) {
        return NextResponse.json({ error: upsertErr.message }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      synced: rows.length,
      whatsappConfigId: config.id,
      wabaId: config.waba_id,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to sync Meta flows' },
      { status: 500 },
    );
  }
}
