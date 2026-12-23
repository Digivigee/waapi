import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { verifyRazorpaySignature } from '@/lib/integrations/phase8';
import { getAccountIntegration } from '@/lib/integrations/server';
import { sendMessageToConversation } from '@/lib/whatsapp/send-message';

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-razorpay-signature');

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const plEntity = (payload?.payload as { payment_link?: { entity?: Record<string, unknown> } } | undefined)
    ?.payment_link?.entity;
  const notes = (plEntity?.notes as Record<string, string> | undefined) ?? {};
  const accountId = notes.account_id ?? null;

  let secret = process.env.RAZORPAY_WEBHOOK_SECRET ?? '';
  if (accountId) {
    const rz = await getAccountIntegration(admin, accountId, 'razorpay');
    if (rz?.credentials?.webhook_secret) {
      secret = rz.credentials.webhook_secret;
    }
  }

  if (!verifyRazorpaySignature({ rawBody, signature, secret })) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  const event = String(payload.event ?? '');
  if (event === 'payment_link.paid' && plEntity?.id) {
    const linkId = String(plEntity.id);
    const paidAt = new Date().toISOString();

    await admin
      .from('orders')
      .update({ payment_status: 'paid', paid_at: paidAt })
      .eq('payment_link_id', linkId);

    await admin
      .from('invoices')
      .update({ payment_status: 'paid', paid_at: paidAt, status: 'paid' })
      .eq('payment_link_id', linkId);

    if (accountId && notes.conversation_id) {
      await sendMessageToConversation(admin, accountId, {
        conversationId: notes.conversation_id,
        messageType: 'text',
        contentText: '✅ Payment received! Thank you — your order/invoice is now marked as paid.',
      }).catch(() => {});
    }
  } else if (event === 'payment_link.expired' && plEntity?.id) {
    const linkId = String(plEntity.id);
    await admin.from('orders').update({ payment_status: 'expired' }).eq('payment_link_id', linkId);
    await admin.from('invoices').update({ payment_status: 'expired' }).eq('payment_link_id', linkId);
  }

  return NextResponse.json({ received: true });
}
