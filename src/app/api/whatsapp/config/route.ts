import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  ForbiddenError,
  PlanLimitExceededError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { assertCanConnectWhatsApp, getSubscriptionUsage } from '@/lib/subscription/guard';
import {
  listWabaPhoneNumbers,
  registerPhoneNumber,
  subscribeWabaToApp,
  verifyPhoneNumber,
} from '@/lib/whatsapp/meta-api';
import {
  explainMetaError,
  metaErrorPayload,
  type MetaErrorContext,
} from '@/lib/whatsapp/meta-error-explain';
import {
  describeWabaPhoneMismatch,
  isNumericMetaId,
  phoneNumberBelongsToWaba,
} from '@/lib/whatsapp/waba-pairing';
import { encrypt } from '@/lib/whatsapp/encryption';
import { resolveVerifyTokenForSave } from '@/lib/whatsapp/verify-token';
import {
  resolveWhatsAppConfig,
  toPublicWhatsAppConfig,
  type WhatsAppConfigRow,
} from '@/lib/whatsapp/resolve-config';
import {
  deleteWhatsAppConfigRow,
  getWhatsAppAdminClient,
  metaFailure,
  setDefaultConfig,
  updateWhatsAppConfigRow,
  verifyConfigAgainstMeta,
} from '@/lib/whatsapp/config-ops';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { getT } from '@/lib/i18n/translate';

const t = getT('Api');

async function resolveAccountId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('account_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data?.account_id) return null;
  return data.account_id as string;
}

/**
 * GET /api/whatsapp/config
 *
 * Returns ALL `whatsapp_config` rows for the caller's account (paginated
 * & searchable) with sensitive credentials stripped/masked.
 *
 * Query params:
 *   - `id`      — optional UUID to verify a specific config against Meta
 *   - `verify`  — if `true`, verifies the default/requested config against Meta
 *   - `page`    — 1-based page number (default 1)
 *   - `limit`   — page size (default 50, max 200)
 *   - `search`  — case-insensitive match on label, display_phone_number, phone_number_id, waba_id
 */
export async function GET(request?: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: t('common.unauthorized') }, { status: 401 });
    }

    const accountId = await resolveAccountId(supabase, user.id);
    if (!accountId) {
      return NextResponse.json(
        {
          connected: false,
          configs: [],
          total: 0,
          page: 1,
          limit: 50,
          max_whatsapp_numbers: null,
          reason: 'no_account',
          message: t('common.profileNotLinked'),
        },
        { status: 200 },
      );
    }

    const url = request ? new URL(request.url) : null;
    const requestedId = url?.searchParams.get('id')?.trim() || null;
    const shouldVerify = url?.searchParams.get('verify') === 'true' || Boolean(requestedId);
    const search = url?.searchParams.get('search')?.trim().toLowerCase() || '';
    const pageRaw = Number.parseInt(url?.searchParams.get('page') ?? '1', 10);
    const limitRaw = Number.parseInt(url?.searchParams.get('limit') ?? '50', 10);
    const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 200) : 50;

    // Single-config live verification mode
    if (requestedId) {
      const config = await resolveWhatsAppConfig(supabase, accountId, {
        configId: requestedId,
      });
      if (!config) {
        return NextResponse.json(
          { connected: false, reason: 'no_config', message: t('whatsappConfig.noConfig') },
          { status: 200 },
        );
      }
      const verified = await verifyConfigAgainstMeta(config);
      return NextResponse.json(verified, { status: 200 });
    }

    const { data: rawRows, error: configError } = await supabase
      .from('whatsapp_config')
      .select('*')
      .eq('account_id', accountId);

    if (configError) {
      console.error('Error fetching whatsapp_config:', configError);
      return NextResponse.json(
        {
          connected: false,
          configs: [],
          total: 0,
          page,
          limit,
          max_whatsapp_numbers: null,
          reason: 'db_error',
          message: t('whatsappConfig.fetchFailed'),
        },
        { status: 200 },
      );
    }

    const allRows = (
      Array.isArray(rawRows) ? rawRows : rawRows ? [rawRows] : []
    ) as WhatsAppConfigRow[];

    // Sort deterministically: default first, active next, newest/oldest stable
    allRows.sort((a, b) => {
      const defDiff = Number(Boolean(b.is_default)) - Number(Boolean(a.is_default));
      if (defDiff !== 0) return defDiff;
      const actDiff = Number(b.is_active !== false) - Number(a.is_active !== false);
      if (actDiff !== 0) return actDiff;
      return (a.created_at ?? '').localeCompare(b.created_at ?? '');
    });

    if (allRows.length === 0) {
      return NextResponse.json(
        {
          connected: false,
          configs: [],
          total: 0,
          connected_count: 0,
          page,
          limit,
          max_whatsapp_numbers: null,
          reason: 'no_config',
          message: t('whatsappConfig.noConfig'),
        },
        { status: 200 },
      );
    }

    const usage = await getSubscriptionUsage(accountId);
    const maxWhatsApp = usage?.limits?.maxWhatsApp ?? null;
    const connectedCount = allRows.filter(
      (r) => r.status === 'connected' && r.is_active !== false,
    ).length;

    const filteredRows = search
      ? allRows.filter((row) => {
          const hay = [
            row.label ?? '',
            row.display_phone_number ?? '',
            row.phone_number_id ?? '',
            row.waba_id ?? '',
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(search);
        })
      : allRows;

    const total = filteredRows.length;
    const start = (page - 1) * limit;
    const pageRows = filteredRows.slice(start, start + limit);
    const summaries = pageRows.map(toPublicWhatsAppConfig);

    // Optional live Meta verification of the default row (used by legacy callers
    // like Settings overview or `?verify=true`).
    if (shouldVerify) {
      const defaultRow = allRows[0];
      const verified = await verifyConfigAgainstMeta(defaultRow);
      return NextResponse.json({
        ...verified,
        configs: summaries,
        total,
        all_total: allRows.length,
        connected_count: connectedCount,
        page,
        limit,
        max_whatsapp_numbers: maxWhatsApp,
      });
    }

    return NextResponse.json({
      connected: connectedCount > 0,
      configs: summaries,
      total,
      all_total: allRows.length,
      connected_count: connectedCount,
      page,
      limit,
      max_whatsapp_numbers: maxWhatsApp,
    });
  } catch (error) {
    console.error('Error in WhatsApp config GET:', error);
    return NextResponse.json(
      { connected: false, reason: 'unknown', message: t('common.internalServerError') },
      { status: 500 },
    );
  }
}

/**
 * POST /api/whatsapp/config
 *
 * Adds a NEW WhatsApp Business number to the caller's account.
 * No hardcoded limit — only checks `subscription_plans.max_whatsapp_numbers`
 * when explicitly set to a positive integer.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin');

    // Enforce plan quota ONLY if max_whatsapp_numbers is a positive integer.
    await assertCanConnectWhatsApp(accountId);

    const limit = checkRateLimit(`whatsapp-admin:${userId}`, RATE_LIMITS.whatsappAdmin);
    if (!limit.success) return rateLimitResponse(limit);

    const body = await request.json();
    const {
      label,
      phone_number_id,
      waba_id,
      access_token,
      verify_token,
      app_secret,
      app_id,
      pin,
      is_default,
      mirror_inbound_media,
    } = body;

    if (!access_token || !phone_number_id) {
      return NextResponse.json(
        { error: t('whatsappConfig.credentialsRequired') },
        { status: 400 },
      );
    }

    if (!isNumericMetaId(phone_number_id)) {
      return NextResponse.json(
        { error: t('whatsappConfig.phoneIdDigits'), field: 'phone_number_id' },
        { status: 400 },
      );
    }
    if (waba_id !== undefined && waba_id !== null && waba_id !== '' && !isNumericMetaId(waba_id)) {
      return NextResponse.json(
        { error: t('whatsappConfig.wabaIdDigits'), field: 'waba_id' },
        { status: 400 },
      );
    }
    if (app_id !== undefined && app_id !== null && app_id !== '' && !isNumericMetaId(String(app_id).trim())) {
      return NextResponse.json(
        { error: 'Meta App ID must contain only numeric digits', field: 'app_id' },
        { status: 400 },
      );
    }

    const metaCtx: MetaErrorContext = { phoneNumberId: phone_number_id, wabaId: waba_id || null };

    if (pin !== undefined && pin !== null && pin !== '') {
      if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
        return NextResponse.json({ error: t('whatsappConfig.pinDigits') }, { status: 400 });
      }
    }

    // Reject if ANY account (or this account) has already claimed this phone_number_id.
    // Global uniqueness keeps webhook routing unambiguous.
    const { data: claimed, error: claimedError } = await getWhatsAppAdminClient()
      .from('whatsapp_config')
      .select('id, account_id')
      .eq('phone_number_id', phone_number_id)
      .maybeSingle();

    if (claimedError) {
      console.error('Error checking phone_number_id ownership:', claimedError);
      return NextResponse.json({ error: t('whatsappConfig.validateFailed') }, { status: 500 });
    }

    if (claimed) {
      const sameAccount = claimed.account_id === accountId;
      return NextResponse.json(
        {
          error: sameAccount
            ? 'This WhatsApp Phone Number ID is already added to your workspace.'
            : t('whatsappConfig.numberLinkedElsewhere'),
        },
        { status: 409 },
      );
    }

    // Verify credentials with Meta BEFORE saving
    let phoneInfo;
    try {
      phoneInfo = await verifyPhoneNumber({
        phoneNumberId: phone_number_id,
        accessToken: access_token,
      });
    } catch (err) {
      return metaFailure(err, 'verify_number', metaCtx);
    }

    // Confirm phone_number_id belongs to waba_id when supplied
    if (waba_id) {
      let wabaNumbers;
      try {
        wabaNumbers = await listWabaPhoneNumbers({
          wabaId: waba_id,
          accessToken: access_token,
        });
      } catch (err) {
        return metaFailure(err, 'waba_phone_numbers', metaCtx);
      }
      if (!phoneNumberBelongsToWaba(wabaNumbers, phone_number_id)) {
        return NextResponse.json(
          {
            error: describeWabaPhoneMismatch(wabaNumbers, phone_number_id, waba_id),
            field: 'waba_id',
            meta: {
              code: null,
              subcode: null,
              fbtrace_id: null,
              step: 'waba_phone_numbers',
              field: 'waba_id',
              message: 'phone_number_id is not listed under waba_id',
            },
          },
          { status: 400 },
        );
      }
    }

    // Determine whether this is the account's first number.
    const { data: existingRows } = await supabase
      .from('whatsapp_config')
      .select('id')
      .eq('account_id', accountId)
      .limit(1);
    const isFirstNumber = !existingRows || existingRows.length === 0;
    const makeDefault = isFirstNumber || is_default === true;

    // Encrypt sensitive credentials before storing
    let encryptedAccessToken: string;
    let encryptedVerifyToken: string | null;
    let encryptedAppSecret: string | null;
    try {
      encryptedAccessToken = encrypt(access_token);
      encryptedVerifyToken = resolveVerifyTokenForSave(verify_token, null);
      encryptedAppSecret =
        typeof app_secret === 'string' && app_secret.trim().length > 0
          ? encrypt(app_secret.trim())
          : null;
    } catch (err) {
      console.error('Encryption failed:', err instanceof Error ? err.message : err);
      return NextResponse.json({ error: t('whatsappConfig.encryptFailed') }, { status: 500 });
    }

    // Step 1: register phone number if PIN supplied; otherwise mark registered
    // (Meta Cloud API v19+ pre-registers numbers during OTP / test setup).
    let registeredAt: string | null = null;
    let registrationError: string | null = null;
    let registrationMeta: ReturnType<typeof metaErrorPayload> | null = null;

    if (!pin) {
      registeredAt = new Date().toISOString();
    } else {
      try {
        await registerPhoneNumber({
          phoneNumberId: phone_number_id,
          accessToken: access_token,
          pin,
        });
        registeredAt = new Date().toISOString();
      } catch (err) {
        const explained = explainMetaError(err, 'register', metaCtx);
        registrationError = explained.summary;
        registrationMeta = metaErrorPayload(explained);
        console.error('Phone number /register failed:', explained.metaMessage, registrationMeta);
      }
    }

    // Step 2: subscribe WABA to app
    let subscribedAppsAt: string | null = null;
    if (waba_id) {
      try {
        await subscribeWabaToApp({
          wabaId: waba_id,
          accessToken: access_token,
        });
        subscribedAppsAt = new Date().toISOString();
      } catch (err) {
        return metaFailure(err, 'subscribe_waba', metaCtx);
      }
    }

    // If explicitly requested as default while other rows exist, unset old default
    // before inserting to respect the partial unique index.
    if (makeDefault && !isFirstNumber) {
      await supabase
        .from('whatsapp_config')
        .update({ is_default: false, updated_at: new Date().toISOString() })
        .eq('account_id', accountId)
        .eq('is_default', true);
    }

    const displayLabel =
      typeof label === 'string' && label.trim().length > 0
        ? label.trim()
        : (phoneInfo as { verified_name?: string })?.verified_name ||
          (isFirstNumber ? 'Primary' : `Number ${phone_number_id.slice(-4)}`);

    const { data: inserted, error: insertError } = await supabase
      .from('whatsapp_config')
      .insert({
        account_id: accountId,
        user_id: userId,
        label: displayLabel,
        display_phone_number:
          (phoneInfo as { display_phone_number?: string })?.display_phone_number ?? null,
        phone_number_id,
        waba_id: waba_id || null,
        app_id: typeof app_id === 'string' && app_id.trim() ? app_id.trim() : null,
        access_token: encryptedAccessToken,
        verify_token: encryptedVerifyToken,
        app_secret: encryptedAppSecret,
        is_default: makeDefault,
        is_active: true,
        mirror_inbound_media: typeof mirror_inbound_media === 'boolean' ? mirror_inbound_media : true,
        status: registrationError ? 'disconnected' : 'connected',
        connected_at: registrationError ? null : new Date().toISOString(),
        registered_at: registrationError ? null : registeredAt,
        subscribed_apps_at: subscribedAppsAt ?? null,
        last_registration_error: registrationError,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (insertError) {
      console.error('Error inserting whatsapp_config:', insertError);
      return NextResponse.json({ error: t('whatsappConfig.saveFailed') }, { status: 500 });
    }

    const summary = inserted ? toPublicWhatsAppConfig(inserted as WhatsAppConfigRow) : null;

    if (registrationError) {
      return NextResponse.json({
        success: false,
        saved: true,
        registered: false,
        registration_error: registrationError,
        error: registrationError,
        meta: registrationMeta,
        phone_info: phoneInfo,
        config: summary,
      });
    }

    return NextResponse.json(
      {
        success: true,
        saved: true,
        registered: registeredAt != null,
        registration_skipped: false,
        phone_info: phoneInfo,
        config: summary,
      },
      { status: 201 },
    );
  } catch (error) {
    if (
      error instanceof UnauthorizedError ||
      error instanceof ForbiddenError ||
      error instanceof PlanLimitExceededError
    ) {
      return toErrorResponse(error);
    }
    console.error('Error in WhatsApp config POST:', error);
    return NextResponse.json({ error: t('common.internalServerError') }, { status: 500 });
  }
}

/**
 * PATCH /api/whatsapp/config
 *
 * Updates a specific WhatsApp number (requires `id` in body).
 * Supports renaming `label`, toggling `is_active` / `mirror_inbound_media`,
 * updating `app_id`, rotating credentials, or switching `is_default`.
 */
export async function PATCH(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin');
    const limit = checkRateLimit(`whatsapp-admin:${userId}`, RATE_LIMITS.whatsappAdmin);
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'WhatsApp config id is required' }, { status: 400 });
    }

    // Convenience shortcut when only setting default
    if (
      body &&
      body.is_default === true &&
      Object.keys(body).every((k) => k === 'id' || k === 'is_default')
    ) {
      const def = await setDefaultConfig(supabase, accountId, id);
      if (!def.ok) {
        return NextResponse.json(
          { error: def.error || 'WhatsApp number not found' },
          { status: def.error ? 500 : 404 },
        );
      }
      const updated = await resolveWhatsAppConfig(supabase, accountId, { configId: id });
      return NextResponse.json({
        success: true,
        config: updated ? toPublicWhatsAppConfig(updated) : null,
      });
    }

    return await updateWhatsAppConfigRow(supabase, accountId, id, body ?? {});
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    console.error('Error in WhatsApp config PATCH:', error);
    return NextResponse.json({ error: t('common.internalServerError') }, { status: 500 });
  }
}

/**
 * DELETE /api/whatsapp/config?id=<uuid>
 *
 * Deletes a specific WhatsApp number. If it was default, automatically
 * promotes another active (or remaining) number to default.
 */
export async function DELETE(request?: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');

    let id = request ? new URL(request.url).searchParams.get('id')?.trim() || '' : '';
    if (!id && request) {
      const body = (await request.json().catch(() => null)) as { id?: string } | null;
      if (typeof body?.id === 'string') id = body.id.trim();
    }

    if (!id) {
      // Backwards-compatible fallback: delete only when account has 1 row.
      const { data: rows } = await supabase
        .from('whatsapp_config')
        .select('id')
        .eq('account_id', accountId);
      const list = (Array.isArray(rows) ? rows : []) as { id: string }[];
      if (list.length === 1) {
        id = list[0].id;
      } else if (list.length > 1) {
        return NextResponse.json(
          { error: 'Please specify the WhatsApp config id to delete' },
          { status: 400 },
        );
      } else {
        return NextResponse.json({ success: true });
      }
    }

    return await deleteWhatsAppConfigRow(supabase, accountId, id);
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    console.error('Error in WhatsApp config DELETE:', error);
    return NextResponse.json({ error: t('common.internalServerError') }, { status: 500 });
  }
}
