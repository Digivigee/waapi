import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { calculatePricingTotals, ORDER_STATUSES, type LineItemInput } from '@/lib/commerce/pricing';
import { generateNextDocNumber } from '@/lib/commerce/server';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const status = url.searchParams.get('status')?.trim();
    const contactId = url.searchParams.get('contactId')?.trim();

    let query = supabase
      .from('orders')
      .select('*, contact:contacts(id, name, phone), items:order_items(*)')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (status && status !== 'all' && (ORDER_STATUSES as readonly string[]).includes(status)) {
      query = query.eq('status', status);
    }
    if (contactId) {
      query = query.eq('contact_id', contactId);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ orders: data ?? [] });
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

    const rawItems = Array.isArray(body.items) ? (body.items as LineItemInput[]) : [];
    if (rawItems.length === 0) {
      return NextResponse.json({ error: 'At least one order item is required' }, { status: 400 });
    }

    const totals = calculatePricingTotals({
      items: rawItems,
      taxRate: Number(body.tax_rate ?? 0),
      discountAmount: Number(body.discount_amount ?? 0),
    });

    const orderNumber =
      typeof body.order_number === 'string' && body.order_number.trim()
        ? body.order_number.trim()
        : await generateNextDocNumber(supabase, accountId, 'orders', 'ORD');

    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .insert({
        account_id: accountId,
        whatsapp_config_id:
          typeof body.whatsapp_config_id === 'string' && body.whatsapp_config_id.trim()
            ? body.whatsapp_config_id.trim()
            : null,
        contact_id:
          typeof body.contact_id === 'string' && body.contact_id.trim()
            ? body.contact_id.trim()
            : null,
        conversation_id:
          typeof body.conversation_id === 'string' && body.conversation_id.trim()
            ? body.conversation_id.trim()
            : null,
        deal_id:
          typeof body.deal_id === 'string' && body.deal_id.trim()
            ? body.deal_id.trim()
            : null,
        order_number: orderNumber,
        status: 'pending',
        currency:
          typeof body.currency === 'string' && body.currency.trim()
            ? body.currency.trim().toUpperCase()
            : 'INR',
        subtotal: totals.subtotal,
        tax_rate: totals.tax_rate,
        tax_amount: totals.tax_amount,
        discount_amount: totals.discount_amount,
        total_amount: totals.total_amount,
        notes:
          typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null,
        shipping_address:
          typeof body.shipping_address === 'string' && body.shipping_address.trim()
            ? body.shipping_address.trim()
            : null,
        created_by: userId,
      })
      .select('*')
      .single();

    if (orderErr || !order) {
      return NextResponse.json(
        { error: orderErr?.message ?? 'Failed to create order' },
        { status: orderErr?.code === '23505' ? 409 : 500 },
      );
    }

    const itemRows = totals.items.map((item) => ({
      account_id: accountId,
      order_id: order.id,
      product_id: item.product_id ?? null,
      name: item.name,
      sku: item.sku ?? null,
      quantity: item.quantity,
      unit_price: item.unit_price,
      line_total: item.line_total,
    }));

    const { data: insertedItems, error: itemsErr } = await supabase
      .from('order_items')
      .insert(itemRows)
      .select('*');

    if (itemsErr) {
      console.warn('[POST /api/commerce/orders] order_items insert error:', itemsErr.message);
    }

    return NextResponse.json(
      { order: { ...order, items: insertedItems ?? itemRows } },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
