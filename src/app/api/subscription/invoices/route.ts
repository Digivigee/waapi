import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import {
  computeGstBreakdown,
  formatSubscriptionInvoiceNumber,
} from '@/lib/platform/phase7';

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const { data, error } = await supabase
      .from('subscription_invoices')
      .select('*')
      .eq('account_id', accountId)
      .order('issue_date', { ascending: false })
      .order('created_at', { ascending: false });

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
    const { supabase, accountId } = await requireRole('admin');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const planName = typeof body.plan_name === 'string' && body.plan_name.trim()
      ? body.plan_name.trim()
      : 'Digivigee API Subscription';
    const subtotal = Number(body.subtotal ?? 0);
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      return NextResponse.json({ error: 'A positive subtotal is required' }, { status: 400 });
    }

    // Load default GST billing profile from account_branding if omitted
    const { data: branding } = await supabase
      .from('account_branding')
      .select('billing_legal_name, billing_gstin, billing_state')
      .eq('account_id', accountId)
      .maybeSingle();

    const sellerState =
      typeof body.seller_state === 'string' && body.seller_state.trim()
        ? body.seller_state.trim()
        : process.env.GST_SELLER_STATE || 'Gujarat';
    const customerState =
      typeof body.customer_state === 'string' && body.customer_state.trim()
        ? body.customer_state.trim()
        : (branding?.billing_state as string | null) ?? null;
    const gstRate = Number(body.gst_rate ?? 18);

    const gst = computeGstBreakdown({
      subtotal,
      gstRate,
      sellerState,
      customerState,
    });

    const year = new Date().getUTCFullYear();
    const { count } = await supabase
      .from('subscription_invoices')
      .select('id', { count: 'exact', head: true });
    const invoiceNumber = formatSubscriptionInvoiceNumber(year, (count ?? 0) + 1);

    const status =
      body.status === 'pending' || body.status === 'void' ? body.status : 'paid';

    const { data, error } = await supabase
      .from('subscription_invoices')
      .insert({
        account_id: accountId,
        subscription_id:
          typeof body.subscription_id === 'string' ? body.subscription_id : null,
        invoice_number: invoiceNumber,
        plan_name: planName,
        billing_cycle:
          typeof body.billing_cycle === 'string' ? body.billing_cycle : 'monthly',
        issue_date:
          typeof body.issue_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.issue_date)
            ? body.issue_date
            : new Date().toISOString().slice(0, 10),
        subtotal: gst.subtotal,
        gst_rate: gst.gstRate,
        cgst_amount: gst.cgstAmount,
        sgst_amount: gst.sgstAmount,
        igst_amount: gst.igstAmount,
        total_amount: gst.totalAmount,
        currency: typeof body.currency === 'string' ? body.currency.trim() || 'INR' : 'INR',
        customer_legal_name:
          (typeof body.customer_legal_name === 'string' ? body.customer_legal_name.trim() : '') ||
          (branding?.billing_legal_name as string | null) ||
          null,
        customer_gstin:
          ((typeof body.customer_gstin === 'string' ? body.customer_gstin.trim() : '') ||
            (branding?.billing_gstin as string | null) ||
            '').toUpperCase() || null,
        customer_state: customerState,
        seller_legal_name:
          (typeof body.seller_legal_name === 'string' ? body.seller_legal_name.trim() : '') ||
          process.env.GST_SELLER_LEGAL_NAME ||
          'DIGIVIGEE',
        seller_gstin:
          (typeof body.seller_gstin === 'string' ? body.seller_gstin.trim() : '') ||
          process.env.GST_SELLER_GSTIN ||
          null,
        seller_state: sellerState,
        payment_reference:
          typeof body.payment_reference === 'string' ? body.payment_reference.trim() || null : null,
        status,
      })
      .select('*')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ invoice: data }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
