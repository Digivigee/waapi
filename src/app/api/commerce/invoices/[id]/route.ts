import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { calculatePricingTotals, type LineItemInput } from '@/lib/commerce/pricing';

const ALLOWED_STATUSES = new Set(['draft', 'sent', 'accepted', 'paid', 'cancelled']);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');
    const { data, error } = await supabase
      .from('invoices')
      .select('*, contact:contacts(id, name, phone)')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    return NextResponse.json({ invoice: data });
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

    const { data: existing } = await supabase
      .from('invoices')
      .select('*')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();
    if (!existing) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (typeof body.status === 'string') {
      if (!ALLOWED_STATUSES.has(body.status)) {
        return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
      }
      patch.status = body.status;
    }

    for (const field of [
      'due_date',
      'gstin_business',
      'gstin_customer',
      'business_name',
      'business_address',
      'terms',
    ]) {
      if (field in body) {
        patch[field] = typeof body[field] === 'string' ? (body[field] as string).trim() || null : null;
      }
    }

    if (Array.isArray(body.line_items) || 'tax_rate' in body || 'discount_amount' in body) {
      const items = Array.isArray(body.line_items)
        ? (body.line_items as LineItemInput[])
        : ((existing.line_items as LineItemInput[]) ?? []);
      const totals = calculatePricingTotals({
        items,
        taxRate: Number('tax_rate' in body ? body.tax_rate : existing.tax_rate ?? 0),
        discountAmount: Number(
          'discount_amount' in body ? body.discount_amount : existing.discount_amount ?? 0,
        ),
      });
      patch.line_items = totals.items;
      patch.subtotal = totals.subtotal;
      patch.tax_rate = totals.tax_rate;
      patch.tax_amount = totals.tax_amount;
      patch.discount_amount = totals.discount_amount;
      patch.total_amount = totals.total_amount;
    }

    const { data, error } = await supabase
      .from('invoices')
      .update(patch)
      .eq('id', id)
      .eq('account_id', accountId)
      .select('*, contact:contacts(id, name, phone)')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ invoice: data });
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
      .from('invoices')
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
