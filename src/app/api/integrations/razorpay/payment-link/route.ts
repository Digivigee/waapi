import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { formatPaymentLinkMessage } from '@/lib/integrations/phase8';
import { getAccountIntegration } from '@/lib/integrations/server';
import { sendMessageToConversation } from '@/lib/whatsapp/send-message';

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as {
      amount?: number;
      currency?: string;
      description?: string;
      customerName?: string;
      customerPhone?: string;
      orderId?: string | null;
      invoiceId?: string | null;
      conversationId?: string | null;
      whatsappConfigId?: string | null;
      sendOnWhatsApp?: boolean;
    } | null;

    const amount = Number(body?.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'A positive amount is required' }, { status: 400 });
    }

    const rz = await getAccountIntegration(supabase, accountId, 'razorpay');
    const keyId = rz?.credentials?.key_id || process.env.RAZORPAY_KEY_ID || '';
    const keySecret = rz?.credentials?.key_secret || process.env.RAZORPAY_KEY_SECRET || '';

    if (!keyId || !keySecret || (rz && !rz.isEnabled)) {
      return NextResponse.json(
        {
          error:
            'Razorpay is not configured. Enable Razorpay under Integrations and add your Key ID & Key Secret (or set RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).',
        },
        { status: 400 },
      );
    }

    const currency = (body?.currency ?? 'INR').toUpperCase();
    const description = body?.description?.trim() || 'Digivigee API Order Payment';
    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

    const res = await fetch('https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(amount * 100),
        currency,
        description,
        customer: {
          ...(body?.customerName ? { name: body.customerName } : {}),
          ...(body?.customerPhone ? { contact: body.customerPhone } : {}),
        },
        notify: { sms: false, email: false },
        notes: {
          account_id: accountId,
          ...(body?.orderId ? { order_id: body.orderId } : {}),
          ...(body?.invoiceId ? { invoice_id: body.invoiceId } : {}),
          ...(body?.conversationId ? { conversation_id: body.conversationId } : {}),
        },
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      short_url?: string;
      error?: { description?: string };
    };

    if (!res.ok || !json.short_url) {
      return NextResponse.json(
        { error: json.error?.description || `Razorpay API error (${res.status})` },
        { status: 502 },
      );
    }

    if (body?.orderId) {
      await supabase
        .from('orders')
        .update({
          payment_link_id: json.id ?? null,
          payment_link_url: json.short_url,
          payment_status: 'created',
        })
        .eq('id', body.orderId)
        .eq('account_id', accountId);
    }
    if (body?.invoiceId) {
      await supabase
        .from('invoices')
        .update({
          payment_link_id: json.id ?? null,
          payment_link_url: json.short_url,
          payment_status: 'created',
        })
        .eq('id', body.invoiceId)
        .eq('account_id', accountId);
    }

    let sent = false;
    if (body?.sendOnWhatsApp && body?.conversationId) {
      await sendMessageToConversation(supabase, accountId, {
        conversationId: body.conversationId,
        whatsappConfigId: body.whatsappConfigId ?? null,
        messageType: 'text',
        contentText: formatPaymentLinkMessage({
          label: description,
          amount,
          currency,
          url: json.short_url,
        }),
        senderId: userId,
      });
      sent = true;
    }

    return NextResponse.json({
      success: true,
      paymentLinkId: json.id ?? null,
      paymentLinkUrl: json.short_url,
      sent,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create payment link' },
      { status: 500 },
    );
  }
}
