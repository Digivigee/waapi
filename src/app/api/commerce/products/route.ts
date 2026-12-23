import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const search = url.searchParams.get('search')?.trim() ?? '';
    const category = url.searchParams.get('category')?.trim() ?? '';
    const activeOnly = url.searchParams.get('activeOnly') === 'true';

    let query = supabase
      .from('catalog_products')
      .select('*')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .limit(250);

    if (activeOnly) query = query.eq('is_active', true);
    if (category) query = query.eq('category', category);
    if (search) {
      query = query.or(
        `name.ilike.%${search}%,sku.ilike.%${search}%,retailer_id.ilike.%${search}%,category.ilike.%${search}%`,
      );
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ products: data ?? [] });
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
    if (!name) {
      return NextResponse.json({ error: 'Product name is required' }, { status: 400 });
    }

    const price = Number(body.price ?? 0);
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: 'Price must be a non-negative number' }, { status: 400 });
    }

    const stockQty =
      body.stock_qty === null || body.stock_qty === undefined || body.stock_qty === ''
        ? null
        : Number.parseInt(String(body.stock_qty), 10);

    const payload = {
      account_id: accountId,
      whatsapp_config_id:
        typeof body.whatsapp_config_id === 'string' && body.whatsapp_config_id.trim()
          ? body.whatsapp_config_id.trim()
          : null,
      meta_catalog_id:
        typeof body.meta_catalog_id === 'string' && body.meta_catalog_id.trim()
          ? body.meta_catalog_id.trim()
          : null,
      retailer_id:
        typeof body.retailer_id === 'string' && body.retailer_id.trim()
          ? body.retailer_id.trim()
          : null,
      name,
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : null,
      price,
      currency:
        typeof body.currency === 'string' && body.currency.trim()
          ? body.currency.trim().toUpperCase()
          : 'INR',
      image_url:
        typeof body.image_url === 'string' && body.image_url.trim()
          ? body.image_url.trim()
          : null,
      category:
        typeof body.category === 'string' && body.category.trim()
          ? body.category.trim()
          : null,
      sku:
        typeof body.sku === 'string' && body.sku.trim() ? body.sku.trim() : null,
      stock_qty: Number.isFinite(stockQty) ? stockQty : null,
      is_active: body.is_active !== false,
    };

    const { data, error } = await supabase
      .from('catalog_products')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      const status = error.code === '23505' ? 409 : 500;
      return NextResponse.json({ error: error.message }, { status });
    }

    return NextResponse.json({ product: data }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
