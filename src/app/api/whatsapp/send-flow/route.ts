import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { decrypt } from '@/lib/whatsapp/encryption';
import { resolveWhatsAppConfig } from '@/lib/whatsapp/resolve-config';
import { resolveContactSendTarget } from '@/lib/whatsapp/wa-identity';

const META_API_VERSION = 'v21.0';

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as {
      conversation_id?: string;
      conversationId?: string;
      whatsapp_config_id?: string | null;
      whatsappConfigId?: string | null;
      flow_id?: string;
      flowId?: string;
      meta_flow_id?: string;
      metaFlowId?: string;
      header?: string;
      body_text?: string;
      bodyText?: string;
      footer?: string;
      cta_text?: string;
      ctaText?: string;
      screen?: string;
      mode?: 'draft' | 'published';
    } | null;

    const conversationId = (body?.conversation_id ?? body?.conversationId ?? '').trim();
    const localFlowId = (body?.flow_id ?? body?.flowId ?? '').trim();
    let metaFlowId = (body?.meta_flow_id ?? body?.metaFlowId ?? '').trim();

    if (!conversationId || (!localFlowId && !metaFlowId)) {
      return NextResponse.json(
        { error: 'conversation_id and flow_id (or meta_flow_id) are required' },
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

    let flowName = metaFlowId || 'WhatsApp Flow';
    let flowStatus = 'PUBLISHED';
    if (localFlowId) {
      const { data: flow } = await supabase
        .from('meta_whatsapp_flows')
        .select('id, meta_flow_id, name, status')
        .eq('id', localFlowId)
        .eq('account_id', accountId)
        .maybeSingle();

      if (!flow) {
        return NextResponse.json({ error: 'Meta flow not found' }, { status: 404 });
      }
      metaFlowId = flow.meta_flow_id as string;
      flowName = flow.name as string;
      flowStatus = String(flow.status ?? 'PUBLISHED');
    }

    const contactRow = Array.isArray(conv.contact) ? conv.contact[0] : conv.contact;
    const target = resolveContactSendTarget(
      contactRow as { phone?: string | null; wa_user_id?: string | null } | null,
    );
    if (!target) {
      return NextResponse.json(
        { error: 'Contact has no reachable phone or WA user ID' },
        { status: 400 },
      );
    }

    const requestedConfigId =
      body?.whatsapp_config_id ??
      body?.whatsappConfigId ??
      (conv.whatsapp_config_id as string | null) ??
      null;

    const config =
      (requestedConfigId
        ? await resolveWhatsAppConfig(supabase, accountId, { configId: requestedConfigId })
        : null) ??
      (await resolveWhatsAppConfig(supabase, accountId, { requireActive: true }));

    if (!config || !config.phone_number_id || !config.access_token) {
      return NextResponse.json(
        { error: 'No active WhatsApp number configured' },
        { status: 400 },
      );
    }

    const headerText = (body?.header ?? '').trim();
    const bodyText =
      (body?.body_text ?? body?.bodyText ?? '').trim() ||
      `Please complete the form: ${flowName}`;
    const footerText = (body?.footer ?? '').trim();
    const ctaText = (body?.cta_text ?? body?.ctaText ?? '').trim() || 'Open Form';
    const flowToken = `${metaFlowId}:${conversationId}`;
    const flowMode =
      body?.mode ?? (flowStatus.toUpperCase() === 'DRAFT' ? 'draft' : 'published');

    const parameters: Record<string, unknown> = {
      flow_message_version: '3',
      flow_token: flowToken,
      flow_id: metaFlowId,
      flow_cta: ctaText.slice(0, 20),
      flow_action: 'navigate',
      mode: flowMode,
    };

    if (body?.screen?.trim()) {
      parameters.flow_action_payload = { screen: body.screen.trim() };
    }

    const interactive: Record<string, unknown> = {
      type: 'flow',
      body: { text: bodyText },
      action: {
        name: 'flow',
        parameters,
      },
    };
    if (headerText) interactive.header = { type: 'text', text: headerText.slice(0, 60) };
    if (footerText) interactive.footer = { text: footerText.slice(0, 60) };

    const accessToken = decrypt(config.access_token);
    const metaUrl = `https://graph.facebook.com/${META_API_VERSION}/${config.phone_number_id}/messages`;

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
        interactive,
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      return NextResponse.json(
        { error: json.error?.message || `Meta API error (${res.status})` },
        { status: 502 },
      );
    }

    const messageId = json.messages?.[0]?.id ?? null;
    const summaryText = `📋 Sent Flow: ${flowName}\n${bodyText}`;
    const nowIso = new Date().toISOString();

    const { data: msg } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        whatsapp_config_id: config.id,
        sender_type: 'agent',
        sender_id: userId,
        content_type: 'interactive',
        content_text: summaryText,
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
      { error: error instanceof Error ? error.message : 'Failed to send Meta flow' },
      { status: 500 },
    );
  }
}
