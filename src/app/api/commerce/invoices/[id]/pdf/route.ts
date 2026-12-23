import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import {
  renderPrintableInvoiceHtml,
  type ComputedLineItem,
} from '@/lib/commerce/pricing';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');

    const { data: invoice, error } = await supabase
      .from('invoices')
      .select('*, contact:contacts(id, name, phone)')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

    const contact = Array.isArray(invoice.contact) ? invoice.contact[0] : invoice.contact;
    const html = renderPrintableInvoiceHtml({
      doc_type: invoice.doc_type === 'invoice' ? 'invoice' : 'quotation',
      doc_number: invoice.doc_number as string,
      issue_date: invoice.issue_date as string,
      due_date: (invoice.due_date as string | null) ?? null,
      status: invoice.status as string,
      business_name: (invoice.business_name as string | null) ?? null,
      business_address: (invoice.business_address as string | null) ?? null,
      gstin_business: (invoice.gstin_business as string | null) ?? null,
      gstin_customer: (invoice.gstin_customer as string | null) ?? null,
      customer_name: (contact?.name as string | null) ?? null,
      customer_phone: (contact?.phone as string | null) ?? null,
      currency: (invoice.currency as string) || 'INR',
      line_items: Array.isArray(invoice.line_items)
        ? (invoice.line_items as ComputedLineItem[])
        : [],
      subtotal: Number(invoice.subtotal) || 0,
      tax_rate: Number(invoice.tax_rate) || 0,
      tax_amount: Number(invoice.tax_amount) || 0,
      discount_amount: Number(invoice.discount_amount) || 0,
      total_amount: Number(invoice.total_amount) || 0,
      terms: (invoice.terms as string | null) ?? null,
    });

    return new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': `inline; filename="${invoice.doc_number}.html"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
