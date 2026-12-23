import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit'
import {
  sendMessageToConversation,
  validateSendMessageParams,
  SendMessageError,
} from '@/lib/whatsapp/send-message'
import { isUniqueViolation } from '@/lib/contacts/dedupe'
import { resolveWhatsAppConfig } from '@/lib/whatsapp/resolve-config'
import { sendOmnichannelReply } from '@/lib/integrations/server'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')

    const limit = checkRateLimit(`send:${userId}`, RATE_LIMITS.send)
    if (!limit.success) {
      return rateLimitResponse(limit)
    }

    const body = await request.json()
    const {
      conversation_id: conversationIdInput,
      contact_id,
      whatsapp_config_id,
      whatsappConfigId,
      message_type,
      content_text,
      media_url,
      filename,
      template_name,
      template_language,
      template_params,
      template_message_params,
      interactive_payload,
      reply_to_message_id,
    } = body

    const requestedConfigId: string | null =
      typeof whatsapp_config_id === 'string' && whatsapp_config_id.trim()
        ? whatsapp_config_id.trim()
        : typeof whatsappConfigId === 'string' && whatsappConfigId.trim()
          ? whatsappConfigId.trim()
          : null

    if ((!conversationIdInput && !contact_id) || !message_type) {
      return NextResponse.json(
        { error: t('send.idsRequired') },
        { status: 400 }
      )
    }

    try {
      validateSendMessageParams({
        messageType: message_type,
        contentText: content_text,
        mediaUrl: media_url,
        templateName: template_name,
        interactivePayload: interactive_payload,
      })
    } catch (err) {
      if (err instanceof SendMessageError) {
        return NextResponse.json({ error: err.message }, { status: err.status })
      }
      throw err
    }

    let conversationId: string | null = null

    if (conversationIdInput) {
      const { data, error: convError } = await supabase
        .from('conversations')
        .select('id, channel, external_thread_id, external_page_id')
        .eq('id', conversationIdInput)
        .eq('account_id', accountId)
        .single()

      if (convError || !data) {
        return NextResponse.json(
          { error: t('common.conversationNotFound') },
          { status: 404 }
        )
      }
      conversationId = data.id

      // Phase 8 omnichannel routing for Instagram DM & Facebook Messenger
      if (
        (data.channel === 'instagram' || data.channel === 'messenger') &&
        data.external_thread_id &&
        data.external_page_id
      ) {
        const text = typeof content_text === 'string' ? content_text.trim() : ''
        if (!text) {
          return NextResponse.json(
            { error: 'Only text replies are currently supported for Instagram / Messenger threads.' },
            { status: 400 }
          )
        }
        const sent = await sendOmnichannelReply({
          db: supabase,
          accountId,
          channel: data.channel,
          pageId: data.external_page_id as string,
          recipientId: data.external_thread_id as string,
          text,
        })
        const nowIso = new Date().toISOString()
        const { data: savedMsg } = await supabase
          .from('messages')
          .insert({
            conversation_id: data.id,
            sender_type: 'agent',
            sender_id: userId,
            content_type: 'text',
            content_text: text,
            message_id: sent.messageId,
            status: 'sent',
          })
          .select('*')
          .single()
        await supabase
          .from('conversations')
          .update({
            last_message_text: text.slice(0, 140),
            last_message_at: nowIso,
            last_reply_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', data.id)
        return NextResponse.json({ message: savedMsg, message_id: sent.messageId })
      }
    } else {
      const { data: contactRow, error: contactErr } = await supabase
        .from('contacts')
        .select('id')
        .eq('id', contact_id)
        .eq('account_id', accountId)
        .maybeSingle()

      if (contactErr || !contactRow) {
        return NextResponse.json(
          { error: t('send.contactNotFound') },
          { status: 404 }
        )
      }

      const targetConfig = await resolveWhatsAppConfig(supabase, accountId, {
        configId: requestedConfigId,
        requireActive: !requestedConfigId,
      })
      if (requestedConfigId && !targetConfig) {
        return NextResponse.json(
          { error: 'Specified WhatsApp number not found in this account.' },
          { status: 400 }
        )
      }

      const resolved = await findOrCreateConversation(
        supabase,
        accountId,
        userId,
        contact_id,
        targetConfig?.id ?? null
      )
      if (!resolved) {
        return NextResponse.json(
          { error: t('send.openConversationFailed') },
          { status: 500 }
        )
      }
      conversationId = resolved
    }

    if (!conversationId) {
      return NextResponse.json(
        { error: t('common.conversationNotFound') },
        { status: 404 }
      )
    }

    try {
      const result = await sendMessageToConversation(supabase, accountId, {
        conversationId,
        messageType: message_type,
        contentText: content_text,
        mediaUrl: media_url,
        filename,
        templateName: template_name,
        templateLanguage: template_language,
        templateParams: template_params,
        templateMessageParams: template_message_params,
        interactivePayload: interactive_payload,
        replyToMessageId: reply_to_message_id,
        senderId: userId,
        whatsappConfigId: requestedConfigId,
      })

      return NextResponse.json({
        success: true,
        message_id: result.messageId,
        whatsapp_message_id: result.whatsappMessageId,
        conversation_id: conversationId,
      })
    } catch (err) {
      if (err instanceof SendMessageError) {
        return NextResponse.json(
          { error: err.message },
          { status: err.status }
        )
      }
      throw err
    }
  } catch (error) {
    console.error('Error in WhatsApp send POST:', error)
    return toErrorResponse(error)
  }
}

type SendSupabase = Awaited<ReturnType<typeof createClient>>

async function findOrCreateConversation(
  supabase: SendSupabase,
  accountId: string,
  userId: string,
  contactId: string,
  whatsappConfigId: string | null,
): Promise<string | null> {
  const findExisting = async () => {
    let query = supabase
      .from('conversations')
      .select('id')
      .eq('account_id', accountId)
      .eq('contact_id', contactId)
    if (whatsappConfigId) {
      query = query.eq('whatsapp_config_id', whatsappConfigId)
    }
    const { data } = await query.limit(1)
    const rows = Array.isArray(data) ? data : data ? [data] : []
    return rows[0]?.id ?? null
  }

  const existingId = await findExisting()
  if (existingId) return existingId

  const { data: created, error } = await supabase
    .from('conversations')
    .insert({
      account_id: accountId,
      user_id: userId,
      contact_id: contactId,
      ...(whatsappConfigId ? { whatsapp_config_id: whatsappConfigId } : {}),
    })
    .select('id')
    .single()

  if (error) {
    if (isUniqueViolation(error)) {
      const racedId = await findExisting()
      if (racedId) return racedId
    }
    console.error('Error creating conversation for contact send:', error.message)
    return null
  }

  return created.id
}
