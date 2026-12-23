import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account'
import { decrypt } from '@/lib/whatsapp/encryption'
import { resolveWhatsAppConfig } from '@/lib/whatsapp/resolve-config'
import { submitMessageTemplate } from '@/lib/whatsapp/meta-api'
import {
  validateTemplatePayload,
  type TemplatePayload,
} from '@/lib/whatsapp/template-validators'
import { buildMetaTemplatePayload } from '@/lib/whatsapp/template-components'
import { ensureMediaHeaderHandle } from '@/lib/whatsapp/template-header-handle'
import { normalizeStatus } from '@/lib/whatsapp/template-status-normalize'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

function buildTemplateRow(
  accountId: string,
  payload: TemplatePayload,
  extras: {
    status: 'DRAFT' | string
    metaTemplateId: string | null
    submissionError: string | null
    whatsappConfigId?: string | null
  },
) {
  return {
    account_id: accountId,
    ...(extras.whatsappConfigId ? { whatsapp_config_id: extras.whatsappConfigId } : {}),
    name: payload.name,
    category: payload.category,
    language: payload.language,
    header_type: payload.header_type ?? null,
    header_content: payload.header_content ?? null,
    header_media_url: payload.header_media_url ?? null,
    header_handle: payload.header_handle ?? null,
    body_text: payload.body_text,
    footer_text: payload.footer_text ?? null,
    buttons: payload.buttons ?? null,
    sample_values: payload.sample_values ?? null,
    status: extras.status,
    meta_template_id: extras.metaTemplateId,
    submission_error: extras.submissionError,
    rejection_reason: null,
    last_submitted_at: new Date().toISOString(),
  }
}

type ExistingTemplate = {
  id: string
  status: string | null
  meta_template_id: string | null
}

function isUnsubmittedDraft(existing: ExistingTemplate) {
  return existing.meta_template_id === null && (existing.status ?? 'DRAFT') === 'DRAFT'
}

async function findExistingTemplate(
  supabase: SupabaseClient,
  accountId: string,
  payload: TemplatePayload,
  whatsappConfigId: string | null,
) {
  let query = supabase
    .from('message_templates')
    .select('id, status, meta_template_id')
    .eq('account_id', accountId)
    .eq('name', payload.name)
    .eq('language', payload.language)
  if (whatsappConfigId) {
    query = query.eq('whatsapp_config_id', whatsappConfigId)
  }
  return query.maybeSingle<ExistingTemplate>()
}

async function saveTemplateRow(
  supabase: SupabaseClient,
  existingDraftId: string | null,
  userId: string,
  row: ReturnType<typeof buildTemplateRow>,
) {
  if (existingDraftId) {
    return supabase
      .from('message_templates')
      .update(row)
      .eq('id', existingDraftId)
      .eq('account_id', row.account_id)
      .is('meta_template_id', null)
      .select()
      .single()
  }
  return supabase
    .from('message_templates')
    .insert({ ...row, user_id: userId })
    .select()
    .single()
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')

    const limit = checkRateLimit(`whatsapp-admin:${userId}`, RATE_LIMITS.whatsappAdmin)
    if (!limit.success) return rateLimitResponse(limit)

    let payload: TemplatePayload & { whatsapp_config_id?: string | null; configId?: string | null }
    try {
      payload = (await request.json()) as TemplatePayload & {
        whatsapp_config_id?: string | null
        configId?: string | null
      }
    } catch {
      return NextResponse.json({ error: t('templates.invalidJsonBody') }, { status: 400 })
    }

    const requestedConfigId =
      typeof payload.whatsapp_config_id === 'string' && payload.whatsapp_config_id.trim()
        ? payload.whatsapp_config_id.trim()
        : typeof payload.configId === 'string' && payload.configId.trim()
          ? payload.configId.trim()
          : null

    if (payload.category === 'Authentication') {
      return NextResponse.json(
        { error: t('templates.authNotSupported') },
        { status: 400 },
      )
    }

    try {
      validateTemplatePayload(payload)
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : t('templates.validationFailed') },
        { status: 400 },
      )
    }

    const { data: existing, error: existingErr } = await findExistingTemplate(
      supabase,
      accountId,
      payload,
      requestedConfigId,
    )
    if (existingErr) {
      return NextResponse.json({ error: t('templates.submitFailed') }, { status: 500 })
    }
    if (existing && !isUnsubmittedDraft(existing)) {
      return NextResponse.json(
        {
          error: t('templates.alreadyExists', {
            name: payload.name,
            language: payload.language,
          }),
        },
        { status: 409 },
      )
    }
    const existingDraftId = existing?.id ?? null

    const dryRun =
      process.env.NODE_ENV !== 'production' &&
      (process.env.WHATSAPP_TEMPLATES_DRY_RUN === 'true' ||
        process.env.WHATSAPP_TEMPLATES_DRY_RUN === '1')

    let metaTemplateId: string
    let metaStatus: string
    let resolvedConfigId: string | null = requestedConfigId

    if (dryRun) {
      metaTemplateId = `dry-run-${crypto.randomUUID()}`
      metaStatus = 'PENDING'
    } else {
      const config = await resolveWhatsAppConfig(supabase, accountId, {
        configId: requestedConfigId,
      })
      if (!config) {
        return NextResponse.json(
          {
            error: requestedConfigId
              ? 'Specified WhatsApp number not found in this account.'
              : t('common.whatsappNotConfiguredConnect'),
          },
          { status: 400 },
        )
      }
      if (!config.waba_id) {
        return NextResponse.json(
          { error: t('common.wabaIdMissing') },
          { status: 400 },
        )
      }
      resolvedConfigId = config.id

      const accessToken = decrypt(config.access_token)

      try {
        await ensureMediaHeaderHandle(payload, accessToken, config.app_id)
      } catch (e) {
        return NextResponse.json(
          { error: e instanceof Error ? e.message : t('templates.headerUploadFailed') },
          { status: 400 },
        )
      }

      const metaPayload = buildMetaTemplatePayload(payload)
      try {
        const meta = await submitMessageTemplate({
          wabaId: config.waba_id,
          accessToken,
          payload: metaPayload,
        })
        metaTemplateId = meta.id
        metaStatus = meta.status
      } catch (e) {
        const message = e instanceof Error ? e.message : t('templates.metaSubmitFailed')
        await saveTemplateRow(
          supabase,
          existingDraftId,
          userId,
          buildTemplateRow(accountId, payload, {
            status: 'DRAFT',
            metaTemplateId: null,
            submissionError: message,
            whatsappConfigId: resolvedConfigId,
          }),
        )
        const isRateLimit = /\b429\b/.test(message)
        return NextResponse.json(
          { error: isRateLimit ? t('templates.rateLimit') : message },
          { status: isRateLimit ? 429 : 502 },
        )
      }
    }

    const { data: row, error: saveErr } = await saveTemplateRow(
      supabase,
      existingDraftId,
      userId,
      buildTemplateRow(accountId, payload, {
        status: normalizeStatus(metaStatus),
        metaTemplateId,
        submissionError: null,
        whatsappConfigId: resolvedConfigId,
      }),
    )

    if (saveErr) {
      // The submit succeeded on Meta's side but we failed to persist
      // locally. That's a data-drift state — surface the meta_template_id
      // so the user can recover via "Sync from Meta".
      return NextResponse.json(
        {
          error: t('templates.submittedSaveFailed', { message: saveErr.message }),
          meta_template_id: metaTemplateId,
        },
        { status: 500 },
      )
    }

    return NextResponse.json({
      success: true,
      template: row,
      dry_run: dryRun,
    })
  } catch (error) {
    // Auth failures map to 401/403. Handled before the generic branch
    // below, which surfaces `error.message` as a 500 — reporting "you
    // aren't an admin" as a template submission failure would send the
    // user chasing the wrong problem.
    if (
      error instanceof UnauthorizedError ||
      error instanceof ForbiddenError
    ) {
      return toErrorResponse(error)
    }
    console.error('Error submitting template:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : t('templates.submitFailed'),
      },
      { status: 500 },
    )
  }
}
