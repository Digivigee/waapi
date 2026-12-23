import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { calculatePricingTotals, type LineItemInput } from '@/lib/commerce/pricing';
import { generateNextDocNumber } from '@/lib/commerce/server';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const docType = url.searchParams.get('docType');
    const contactId = url.searchParams.get('contactId');

    let query = supabase
      .from('invoices')
      .select('*, contact:contacts(id, name, phone)')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (docType === 'quotation' || docType === 'invoice') {
      query = query.eq('doc_type', docType);
    }
    if (contactId) {
      query = query.eq('contact_id', contactId);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ invoices: data ?? [] });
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

    const docType = body.doc_type === 'invoice' ? 'invoice' : 'quotation';
    const prefix = docType === 'invoice' ? 'INV' : 'QTN';
    const rawItems = Array.isArray(body.line_items) ? (body.line_items as LineItemInput[]) : [];

    if (rawItems.length === 0) {
      return NextResponse.json({ error: 'At least one line item is required' }, { status: 400 });
    }

    const totals = calculatePricingTotals({
      items: rawItems,
      taxRate: Number(body.tax_rate ?? 0),
      discountAmount: Number(body.discount_amount ?? 0),
    });

    const docNumber =
      typeof body.doc_number === 'string' && body.doc_number.trim()
        ? body.doc_number.trim()
        : await generateNextDocNumber(supabase, accountId, 'invoices', prefix);

    const { data, error } = await supabase
      .from('invoices')
      .insert({
        account_id: accountId,
        order_id:
          typeof body.order_id === 'string' && body.order_id.trim() ? body.order_id.trim() : null,
        contact_id:
          typeof body.contact_id === 'string' && body.contact_id.trim()
            ? body.contact_id.trim()
            : null,
        conversation_id:
          typeof body.conversation_id === 'string' && body.conversation_id.trim()
            ? body.conversation_id.trim()
            : null,
        deal_id:
          typeof body.deal_id === 'string' && body.deal_id.trim() ? body.deal_id.trim() : null,
        doc_type: docType,
        doc_number: docNumber,
        issue_date:
          typeof body.issue_date === 'string' && body.issue_date.trim()
            ? body.issue_date.trim()
            : new Date().toISOString().slice(0, 10),
        due_date:
          typeof body.due_date === 'string' && body.due_date.trim()
            ? body.due_date.trim()
            : null,
        gstin_business:
          typeof body.gstin_business === 'string' ? body.gstin_business.trim() || null : null,
        gstin_customer:
          typeof body.gstin_customer === 'string' ? body.gstin_customer.trim() || null : null,
        business_name:
          typeof body.business_name === 'string' ? body.business_name.trim() || null : null,
        business_address:
          typeof body.business_address === 'string' ? body.business_address.trim() || null : null,
        line_items: totals.items,
        currency:
          typeof body.currency === 'string' && body.currency.trim()
            ? body.currency.trim().toUpperCase()
            : 'INR',
        subtotal: totals.subtotal,
        tax_rate: totals.tax_rate,
        tax_amount: totals.tax_amount,
        discount_amount: totals.discount_amount,
        total_amount: totals.total_amount,
        terms: typeof body.terms === 'string' ? body.terms.trim() || null : null,
        status: 'draft',
        created_by: userId,
      })
      .select('*, contact:contacts(id, name, phone)')
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: error.code === '23505' ? 409 : 500 },
      );
    }

    return NextResponse.json({ invoice: data }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
