import { NextResponse } from 'next/server'
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account'
import { decrypt } from '@/lib/whatsapp/encryption'
import { resolveWhatsAppConfig } from '@/lib/whatsapp/resolve-config'
import {
  deleteMessageTemplate,
  editMessageTemplate,
} from '@/lib/whatsapp/meta-api'
import {
  validateTemplatePayload,
  type TemplatePayload,
} from '@/lib/whatsapp/template-validators'
import { buildMetaTemplatePayload } from '@/lib/whatsapp/template-components'
import { ensureMediaHeaderHandle } from '@/lib/whatsapp/template-header-handle'
import { canEditTemplateCategory } from '@/lib/whatsapp/template-category-edit'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

const EDITABLE_STATUSES = new Set(['APPROVED', 'REJECTED', 'PAUSED'])

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isDryRun(): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    (process.env.WHATSAPP_TEMPLATES_DRY_RUN === 'true' ||
      process.env.WHATSAPP_TEMPLATES_DRY_RUN === '1')
  )
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    if (!UUID_RE.test(id)) {
      return NextResponse.json(
        { error: t('templates.invalidId') },
        { status: 400 },
      )
    }
    const { supabase, accountId, userId } = await requireRole('admin')

    const limit = checkRateLimit(`whatsapp-admin:${userId}`, RATE_LIMITS.whatsappAdmin)
    if (!limit.success) return rateLimitResponse(limit)

    let payload: TemplatePayload
    try {
      payload = (await request.json()) as TemplatePayload
    } catch {
      return NextResponse.json({ error: t('templates.invalidJsonBody') }, { status: 400 })
    }

    const { data: existing, error: lookupErr } = await supabase
      .from('message_templates')
      .select('id, name, status, category, meta_template_id, language, whatsapp_config_id')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle()
    if (lookupErr || !existing) {
      return NextResponse.json({ error: t('templates.notFound') }, { status: 404 })
    }

    if (!existing.meta_template_id) {
      return NextResponse.json(
        { error: t('templates.neverSubmitted') },
        { status: 400 },
      )
    }

    if (!EDITABLE_STATUSES.has(existing.status)) {
      return NextResponse.json(
        { error: t('templates.statusNotEditable', { status: String(existing.status) }) },
        { status: 400 },
      )
    }

    if (payload.category === 'Authentication') {
      return NextResponse.json(
        { error: t('templates.authNotEditable') },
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

    const categoryChanged = payload.category !== existing.category
    if (categoryChanged && !canEditTemplateCategory(existing.status)) {
      return NextResponse.json(
        { error: t('templates.categoryLockedApproved') },
        { status: 400 },
      )
    }

    if (!isDryRun()) {
      const existingConfigId =
        (existing as { whatsapp_config_id?: string | null }).whatsapp_config_id ?? null
      const config =
        (existingConfigId
          ? await resolveWhatsAppConfig(supabase, accountId, { configId: existingConfigId })
          : null) ?? (await resolveWhatsAppConfig(supabase, accountId))
      if (!config) {
        return NextResponse.json(
          { error: t('common.whatsappNotConfiguredDot') },
          { status: 400 },
        )
      }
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
        await editMessageTemplate({
          metaTemplateId: existing.meta_template_id,
          accessToken,
          components: metaPayload.components,
          category: categoryChanged ? metaPayload.category : undefined,
        })
      } catch (e) {
        const message = e instanceof Error ? e.message : t('templates.metaEditFailed')
        await supabase
          .from('message_templates')
          .update({
            submission_error: message,
            last_submitted_at: new Date().toISOString(),
          })
          .eq('id', id)
          .eq('account_id', accountId)
        return NextResponse.json({ error: message }, { status: 502 })
      }
    }

    // Meta accepted the edit — status flips back to PENDING for review.
    const { data: row, error: updErr } = await supabase
      .from('message_templates')
      .update({
        category: payload.category,
        header_type: payload.header_type ?? null,
        header_content: payload.header_content ?? null,
        header_media_url: payload.header_media_url ?? null,
        header_handle: payload.header_handle ?? null,
        body_text: payload.body_text,
        footer_text: payload.footer_text ?? null,
        buttons: payload.buttons ?? null,
        sample_values: payload.sample_values ?? null,
        status: 'PENDING',
        submission_error: null,
        rejection_reason: null,
        last_submitted_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('account_id', accountId)
      .select()
      .single()

    if (updErr) {
      return NextResponse.json(
        {
          error: t('templates.editedSaveFailed', { message: updErr.message }),
        },
        { status: 500 },
      )
    }

    return NextResponse.json({
      success: true,
      template: row,
      dry_run: isDryRun(),
    })
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error)
    }
    console.error('Error editing template:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : t('templates.editFailed'),
      },
      { status: 500 },
    )
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    if (!UUID_RE.test(id)) {
      return NextResponse.json(
        { error: t('templates.invalidId') },
        { status: 400 },
      )
    }
    // Deleting removes the template on Meta first; same reasoning as
    // the PATCH handler above.
    const { supabase, accountId, userId } = await requireRole('admin')

    const limit = checkRateLimit(`whatsapp-admin:${userId}`, RATE_LIMITS.whatsappAdmin)
    if (!limit.success) return rateLimitResponse(limit)

    const { data: existing, error: lookupErr } = await supabase
      .from('message_templates')
      .select('id, name, meta_template_id, whatsapp_config_id')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle()
    if (lookupErr || !existing) {
      return NextResponse.json({ error: t('templates.notFound') }, { status: 404 })
    }

    if (
      existing.meta_template_id &&
      !existing.meta_template_id.startsWith('dry-run-') &&
      !isDryRun()
    ) {
      const existingConfigId =
        (existing as { whatsapp_config_id?: string | null }).whatsapp_config_id ?? null
      const config =
        (existingConfigId
          ? await resolveWhatsAppConfig(supabase, accountId, { configId: existingConfigId })
          : null) ?? (await resolveWhatsAppConfig(supabase, accountId))
      if (!config || !config.waba_id) {
        return NextResponse.json(
          { error: t('templates.notConfiguredDelete') },
          { status: 400 },
        )
      }
      const accessToken = decrypt(config.access_token)
      try {
        await deleteMessageTemplate({
          wabaId: config.waba_id,
          accessToken,
          name: existing.name,
          metaTemplateId: existing.meta_template_id,
        })
      } catch (e) {
        const message = e instanceof Error ? e.message : t('templates.metaDeleteFailed')
        return NextResponse.json({ error: message }, { status: 502 })
      }
    }

    const { error: delErr } = await supabase
      .from('message_templates')
      .delete()
      .eq('id', id)
      .eq('account_id', accountId)
    if (delErr) {
      return NextResponse.json(
        {
          error: t('templates.deletedLocalFailed', { message: delErr.message }),
        },
        { status: 500 },
      )
    }

    return NextResponse.json({ success: true, dry_run: isDryRun() })
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error)
    }
    console.error('Error deleting template:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : t('templates.deleteFailed'),
      },
      { status: 500 },
    )
  }
}
