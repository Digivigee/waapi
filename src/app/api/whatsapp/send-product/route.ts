import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { decrypt } from '@/lib/whatsapp/encryption';
import { sendMediaMessage, sendTextMessage } from '@/lib/whatsapp/meta-api';
import { resolveWhatsAppConfig } from '@/lib/whatsapp/resolve-config';
import { resolveContactSendTarget } from '@/lib/whatsapp/wa-identity';
import { formatMoney } from '@/lib/commerce/pricing';

const META_API_VERSION = 'v21.0';

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as {
      conversation_id?: string;
      whatsapp_config_id?: string | null;
      product_id?: string;
      product_ids?: string[];
      caption?: string;
    } | null;

    const conversationId = body?.conversation_id?.trim() ?? '';
    const productIds = Array.isArray(body?.product_ids)
      ? body!.product_ids!.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      : body?.product_id
        ? [body.product_id]
        : [];

    if (!conversationId || productIds.length === 0) {
      return NextResponse.json(
        { error: 'conversation_id and product_id (or product_ids) are required' },
        { status: 400 },
      );
    }

    const { data: conv } = await supabase
      .from('conversations')
      .select('id, whatsapp_config_id, contact:contacts(id, phone, wa_user_id)')
      .eq('id', conversationId)
      .eq('account_id', accountId)
      .maybeSingle();

    if (!conv) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const contactRow = Array.isArray(conv.contact) ? conv.contact[0] : conv.contact;
    const target = resolveContactSendTarget(contactRow as { phone?: string | null; wa_user_id?: string | null } | null);
    if (!target) {
      return NextResponse.json({ error: 'Contact has no reachable phone or WA user ID' }, { status: 400 });
    }

    const { data: products } = await supabase
      .from('catalog_products')
      .select('*')
      .eq('account_id', accountId)
      .in('id', productIds);

    if (!products || products.length === 0) {
      return NextResponse.json({ error: 'No matching products found' }, { status: 404 });
    }

    const targetConfigId =
      body?.whatsapp_config_id ?? (conv.whatsapp_config_id as string | null) ?? null;
    const config =
      (targetConfigId
        ? await resolveWhatsAppConfig(supabase, accountId, { configId: targetConfigId })
        : null) ??
      (await resolveWhatsAppConfig(supabase, accountId, { requireActive: true }));

    if (!config || !config.phone_number_id || !config.access_token) {
      return NextResponse.json({ error: 'No active WhatsApp number configured' }, { status: 400 });
    }

    const accessToken = decrypt(config.access_token);
    const primary = products[0];
    const allHaveMetaCatalog = products.every(
      (p) => Boolean(p.meta_catalog_id) && Boolean(p.retailer_id) && p.meta_catalog_id === primary.meta_catalog_id,
    );

    const fallbackLines = products.map(
      (p) =>
        `• *${p.name}* — ${formatMoney(p.price, p.currency)}${p.sku ? ` (SKU: ${p.sku})` : ''}${p.description ? `\n  ${p.description}` : ''}`,
    );
    const summaryText = [body?.caption?.trim(), ...fallbackLines].filter(Boolean).join('\n\n');

    let messageId: string | null = null;
    let contentType: 'interactive' | 'image' | 'text' = 'text';
    let mediaUrl: string | null = null;

    if (allHaveMetaCatalog) {
      // Attempt Meta native interactive product / product_list message
      const metaUrl = `https://graph.facebook.com/${META_API_VERSION}/${config.phone_number_id}/messages`;
      const interactivePayload =
        products.length === 1
          ? {
              type: 'product',
              body: { text: body?.caption?.trim() || `${primary.name} — ${formatMoney(primary.price, primary.currency)}` },
              action: {
                catalog_id: primary.meta_catalog_id,
                product_retailer_id: primary.retailer_id,
              },
            }
          : {
              type: 'product_list',
              header: { type: 'text', text: 'Featured Products' },
              body: { text: body?.caption?.trim() || 'Browse these products from our catalog:' },
              action: {
                catalog_id: primary.meta_catalog_id,
                sections: [
                  {
                    title: 'Catalog',
                    product_items: products.slice(0, 30).map((p) => ({
                      product_retailer_id: p.retailer_id,
                    })),
                  },
                ],
              },
            };

      const res = await fetch(metaUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: target.target,
          type: 'interactive',
          interactive: interactivePayload,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        messageId = json?.messages?.[0]?.id ?? null;
        contentType = 'interactive';
      }
    }

    if (!messageId) {
      if (products.length === 1 && primary.image_url) {
        const res = await sendMediaMessage({
          phoneNumberId: config.phone_number_id,
          accessToken,
          to: target.target,
          kind: 'image',
          link: primary.image_url,
          caption: summaryText,
        });
        messageId = res.messageId;
        contentType = 'image';
        mediaUrl = primary.image_url;
      } else {
        const res = await sendTextMessage({
          phoneNumberId: config.phone_number_id,
          accessToken,
          to: target.target,
          text: summaryText,
        });
        messageId = res.messageId;
        contentType = 'text';
      }
    }

    const nowIso = new Date().toISOString();
    const { data: msg } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        whatsapp_config_id: config.id,
        sender_type: 'agent',
        sender_id: userId,
        content_type: contentType,
        content_text: summaryText,
        media_url: mediaUrl,
        message_id: messageId,
        status: 'sent',
      })
      .select('*')
      .single();

    await supabase
      .from('conversations')
      .update({
        last_message_text: summaryText.slice(0, 140),
        last_message_at: nowIso,
        last_reply_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', conversationId);

    return NextResponse.json({ success: true, message: msg, messageId });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to send product' },
      { status: 500 },
    );
  }
}
