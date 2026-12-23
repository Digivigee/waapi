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

interface MetaCatalogProduct {
  id?: string;
  retailer_id?: string;
  name?: string;
  description?: string;
  price?: string | number;
  currency?: string;
  image_url?: string;
  category?: string;
  availability?: string;
}

function parseMetaPrice(raw: string | number | undefined): { amount: number; currency?: string } {
  if (typeof raw === 'number') return { amount: raw };
  if (typeof raw !== 'string') return { amount: 0 };
  // Meta returns either "1999.00 INR" or "₹1,999.00" or "1999"
  const cleaned = raw.replace(/,/g, '').trim();
  const numMatch = /(\d+(?:\.\d+)?)/.exec(cleaned);
  const currMatch = /\b([A-Z]{3})\b/.exec(cleaned);
  return {
    amount: numMatch ? Number.parseFloat(numMatch[1]) : 0,
    currency: currMatch?.[1],
  };
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const body = (await request.json().catch(() => null)) as {
      whatsapp_config_id?: string | null;
      meta_catalog_id?: string | null;
    } | null;

    const metaCatalogId = body?.meta_catalog_id?.trim() ?? '';
    if (!metaCatalogId) {
      return NextResponse.json(
        { error: 'meta_catalog_id is required to sync from Meta Commerce Catalog' },
        { status: 400 },
      );
    }

    const config = await resolveWhatsAppConfig(supabase, accountId, {
      configId: body?.whatsapp_config_id ?? null,
      requireActive: !body?.whatsapp_config_id,
    });
    if (!config || !config.access_token) {
      return NextResponse.json(
        { error: 'No active WhatsApp number configured for Meta Catalog sync' },
        { status: 400 },
      );
    }

    const accessToken = decrypt(config.access_token);
    const fields = 'id,retailer_id,name,description,price,currency,image_url,category,availability';
    const url = `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(metaCatalogId)}/products?fields=${fields}&limit=100`;

    const metaRes = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
    const metaJson = (await metaRes.json().catch(() => ({}))) as {
      data?: MetaCatalogProduct[];
      error?: { message?: string };
    };

    if (!metaRes.ok) {
      return NextResponse.json(
        { error: metaJson.error?.message || `Meta API error (${metaRes.status})` },
        { status: 502 },
      );
    }

    const items = Array.isArray(metaJson.data) ? metaJson.data : [];
    let synced = 0;
    let skipped = 0;

    for (const item of items) {
      const retailerId = item.retailer_id?.trim() || item.id?.trim();
      const name = item.name?.trim();
      if (!retailerId || !name) {
        skipped++;
        continue;
      }

      const parsedPrice = parseMetaPrice(item.price);
      const currency = (item.currency || parsedPrice.currency || 'INR').toUpperCase();
      const isActive = item.availability ? item.availability.toLowerCase() !== 'out of stock' : true;

      const row = {
        account_id: accountId,
        whatsapp_config_id: config.id,
        meta_catalog_id: metaCatalogId,
        retailer_id: retailerId,
        name,
        description: item.description?.trim() || null,
        price: parsedPrice.amount,
        currency,
        image_url: item.image_url?.trim() || null,
        category: item.category?.trim() || null,
        is_active: isActive,
        updated_at: new Date().toISOString(),
      };

      const { data: existing } = await supabase
        .from('catalog_products')
        .select('id')
        .eq('account_id', accountId)
        .eq('retailer_id', retailerId)
        .maybeSingle();

      if (existing?.id) {
        await supabase.from('catalog_products').update(row).eq('id', existing.id);
      } else {
        await supabase.from('catalog_products').insert(row);
      }
      synced++;
    }

    return NextResponse.json({ success: true, synced, skipped, total: items.length });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
