import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { parseMetaOmnichannelEvents } from '@/lib/integrations/phase8';
import { verifyMetaWebhookSignatureWithSecrets, verifyTokenMatches } from '@/lib/whatsapp/webhook-signature';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');
  const expected = process.env.META_OMNICHANNEL_VERIFY_TOKEN || process.env.META_APP_SECRET || '';

  if (mode === 'subscribe' && challenge && token && verifyTokenMatches(token, expected)) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');
  const secrets = (process.env.META_APP_SECRET ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (secrets.length > 0 && !verifyMetaWebhookSignatureWithSecrets(rawBody, signature, secrets)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const events = parseMetaOmnichannelEvents(payload);
  if (events.length === 0) {
    return NextResponse.json({ received: true, processed: 0 });
  }

  const admin = supabaseAdmin();
  let processed = 0;

  for (const ev of events) {
    // Match account_integrations row configured for this page_id & channel
    const { data: integrations } = await admin
      .from('account_integrations')
      .select('account_id, config, is_enabled')
      .eq('provider', ev.channel)
      .eq('is_enabled', true);

    const matched = (integrations ?? []).find((row) => {
      const cfg = (row.config as Record<string, unknown>) ?? {};
      return String(cfg.page_id ?? '') === ev.pageId;
    });
    if (!matched) continue;

    const accountId = matched.account_id as string;

    // Find or create conversation scoped by (account_id, channel, external_thread_id)
    const { data: existingConv } = await admin
      .from('conversations')
      .select('id, contact_id')
      .eq('account_id', accountId)
      .eq('channel', ev.channel)
      .eq('external_thread_id', ev.senderId)
      .maybeSingle();

    let conversationId = existingConv?.id as string | undefined;
    let contactId = existingConv?.contact_id as string | undefined;

    if (!conversationId) {
      const { data: acc } = await admin
        .from('accounts')
        .select('owner_user_id')
        .eq('id', accountId)
        .maybeSingle();
      const ownerId = (acc?.owner_user_id as string | null) ?? null;

      const syntheticPhone = `${ev.channel}:${ev.senderId}`;
      const { data: newContact } = await admin
        .from('contacts')
        .insert({
          account_id: accountId,
          user_id: ownerId,
          name: `${ev.channel === 'instagram' ? 'IG' : 'Messenger'} User ${ev.senderId.slice(-4)}`,
          phone: syntheticPhone,
          lead_source: ev.channel,
        })
        .select('id')
        .single();

      contactId = newContact?.id as string | undefined;
      if (!contactId) continue;

      const { data: newConv } = await admin
        .from('conversations')
        .insert({
          account_id: accountId,
          user_id: ownerId,
          contact_id: contactId,
          channel: ev.channel,
          external_thread_id: ev.senderId,
          external_page_id: ev.pageId,
          status: 'open',
          last_message_text: ev.text.slice(0, 140),
          last_message_at: ev.timestampIso,
          last_inbound_at: ev.timestampIso,
          unread_count: 1,
        })
        .select('id')
        .single();
      conversationId = newConv?.id as string | undefined;
    }

    if (!conversationId) continue;

    await admin.from('messages').insert({
      conversation_id: conversationId,
      sender_type: 'customer',
      content_type: ev.mediaUrl ? 'image' : 'text',
      content_text: ev.text,
      media_url: ev.mediaUrl,
      message_id: ev.messageId,
      status: 'delivered',
      created_at: ev.timestampIso,
    });

    await admin
      .from('conversations')
      .update({
        last_message_text: ev.text.slice(0, 140),
        last_message_at: ev.timestampIso,
        last_inbound_at: ev.timestampIso,
        updated_at: new Date().toISOString(),
      })
      .eq('id', conversationId);

    processed++;
  }

  return NextResponse.json({ received: true, processed });
}
