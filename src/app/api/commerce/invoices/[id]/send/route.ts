import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { formatMoney, type ComputedLineItem } from '@/lib/commerce/pricing';
import { sendMessageToConversation } from '@/lib/whatsapp/send-message';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => ({}))) as {
      conversation_id?: string | null;
      whatsapp_config_id?: string | null;
    };

    const { data: invoice } = await supabase
      .from('invoices')
      .select('*, contact:contacts(id, name, phone)')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (!invoice) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    let conversationId =
      body.conversation_id?.trim() || (invoice.conversation_id as string | null) || null;

    if (!conversationId && invoice.contact_id) {
      const { data: conv } = await supabase
        .from('conversations')
        .select('id')
        .eq('account_id', accountId)
        .eq('contact_id', invoice.contact_id)
        .order('last_message_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      conversationId = (conv?.id as string | null) ?? null;
    }

    if (!conversationId) {
      return NextResponse.json(
        { error: 'No conversation linked to this document. Provide conversation_id.' },
        { status: 400 },
      );
    }

    const label = invoice.doc_type === 'invoice' ? 'Invoice' : 'Quotation';
    const currency = (invoice.currency as string) || 'INR';
    const items = Array.isArray(invoice.line_items)
      ? (invoice.line_items as ComputedLineItem[])
      : [];
    const lines = items.map(
      (i) => `• ${i.name} × ${i.quantity} = ${formatMoney(i.line_total, currency)}`,
    );

    const origin = new URL(request.url).origin;
    const pdfUrl = `${origin}/api/commerce/invoices/${id}/pdf`;

    const summary = [
      `📄 *${label} ${invoice.doc_number}*`,
      invoice.business_name ? `From: ${invoice.business_name}` : null,
      invoice.gstin_business ? `GSTIN: ${invoice.gstin_business}` : null,
      '',
      ...lines,
      '',
      Number(invoice.discount_amount) > 0
        ? `Discount: -${formatMoney(invoice.discount_amount, currency)}`
        : null,
      Number(invoice.tax_rate) > 0
        ? `Tax / GST (${invoice.tax_rate}%): ${formatMoney(invoice.tax_amount, currency)}`
        : null,
      `*Total: ${formatMoney(invoice.total_amount, currency)}*`,
      invoice.due_date ? `Due Date: ${invoice.due_date}` : null,
      '',
      `View / Download: ${pdfUrl}`,
    ]
      .filter((line) => line !== null)
      .join('\n');

    const sent = await sendMessageToConversation(supabase, accountId, {
      conversationId,
      whatsappConfigId: body.whatsapp_config_id ?? null,
      messageType: 'text',
      contentText: summary,
      senderId: userId,
    });

    await supabase
      .from('invoices')
      .update({
        status: invoice.status === 'draft' ? 'sent' : invoice.status,
        conversation_id: conversationId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('account_id', accountId);

    return NextResponse.json({ success: true, whatsappMessageId: sent.whatsappMessageId });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to send invoice' },
      { status: 500 },
    );
  }
}
