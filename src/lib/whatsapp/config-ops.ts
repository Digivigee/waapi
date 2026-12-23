import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import {
  getSubscribedApps,
  listWabaPhoneNumbers,
  registerPhoneNumber,
  subscribeWabaToApp,
  verifyPhoneNumber,
} from '@/lib/whatsapp/meta-api';
import {
  explainMetaError,
  metaErrorPayload,
  type MetaConnectStep,
  type MetaErrorContext,
} from '@/lib/whatsapp/meta-error-explain';
import {
  appSubscriptionState,
  describeWabaPhoneMismatch,
  isNumericMetaId,
  phoneNumberBelongsToWaba,
} from '@/lib/whatsapp/waba-pairing';
import { decrypt, encrypt } from '@/lib/whatsapp/encryption';
import { resolveVerifyTokenForSave } from '@/lib/whatsapp/verify-token';
import {
  toPublicWhatsAppConfig,
  type WhatsAppConfigRow,
} from '@/lib/whatsapp/resolve-config';
import { getT } from '@/lib/i18n/translate';

const t = getT('Api');

// Lazy-initialised service-role client used only to detect global
// phone_number_id conflicts across accounts under RLS.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _adminClient: any = null;
export function getWhatsAppAdminClient() {
  if (!_adminClient) {
    _adminClient = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );
  }
  return _adminClient;
}

export function metaFailure(
  err: unknown,
  step: MetaConnectStep,
  ctx: MetaErrorContext,
) {
  const explained = explainMetaError(err, step, ctx);
  console.error(`[whatsapp/config] Meta ${step} failed:`, explained.metaMessage, {
    code: explained.code,
    subcode: explained.subcode,
    fbtrace_id: explained.fbtraceId,
  });
  return NextResponse.json(
    { error: explained.summary, meta: metaErrorPayload(explained) },
    { status: explained.httpStatus },
  );
}

export async function verifyConfigAgainstMeta(config: WhatsAppConfigRow) {
  let accessToken: string;
  try {
    accessToken = decrypt(config.access_token);
  } catch (err) {
    console.error('[whatsapp/config] Token decryption failed:', err);
    return {
      connected: false,
      reason: 'token_corrupted' as const,
      needs_reset: true,
      message: t('whatsappConfig.tokenCorrupted'),
      config: toPublicWhatsAppConfig(config),
    };
  }

  let phoneInfo;
  try {
    phoneInfo = await verifyPhoneNumber({
      phoneNumberId: config.phone_number_id,
      accessToken,
    });
  } catch (err) {
    const explained = explainMetaError(err, 'verify_number', {
      phoneNumberId: config.phone_number_id,
      wabaId: config.waba_id,
    });
    console.error('[whatsapp/config] Meta API verification failed:', explained.metaMessage);
    return {
      connected: false,
      reason: 'meta_api_error' as const,
      message: explained.summary,
      meta: metaErrorPayload(explained),
      config: toPublicWhatsAppConfig(config),
    };
  }

  let wabaSubscription: {
    checked: boolean;
    subscribed: boolean | null;
    app_id_match: boolean | null;
    error?: string;
  } = { checked: false, subscribed: null, app_id_match: null };

  if (config.waba_id) {
    try {
      const subs = await getSubscribedApps({ wabaId: config.waba_id, accessToken });
      const appId = config.app_id?.trim() || process.env.META_APP_ID;
      const state = appSubscriptionState(subs, appId);
      wabaSubscription = {
        checked: true,
        subscribed: state.subscribed,
        app_id_match: state.appIdMatch,
      };
    } catch (err) {
      const explained = explainMetaError(err, 'subscribed_apps', { wabaId: config.waba_id });
      wabaSubscription = {
        checked: true,
        subscribed: null,
        app_id_match: null,
        error: explained.summary,
      };
    }
  }

  return {
    connected: true,
    phone_info: phoneInfo,
    waba_subscription: wabaSubscription,
    config: toPublicWhatsAppConfig(config),
  };
}

/**
 * Set a specific config row as default for an account. Uses the atomic
 * `set_default_whatsapp_config` RPC when available, with a safe sequential
 * fallback for minimal environments / mocks.
 */
export async function setDefaultConfig(
  supabase: SupabaseClient,
  accountId: string,
  configId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (typeof supabase.rpc === 'function') {
    const { data, error } = await supabase.rpc('set_default_whatsapp_config', {
      p_account_id: accountId,
      p_config_id: configId,
    });
    if (!error) {
      return { ok: data !== false };
    }
    console.warn('[whatsapp/config] set_default_whatsapp_config RPC fallback:', error.message);
  }

  const now = new Date().toISOString();
  const { error: unsetErr } = await supabase
    .from('whatsapp_config')
    .update({ is_default: false, updated_at: now })
    .eq('account_id', accountId)
    .eq('is_default', true)
    .neq('id', configId);
  if (unsetErr) return { ok: false, error: unsetErr.message };

  const { error: setErr } = await supabase
    .from('whatsapp_config')
    .update({ is_default: true, is_active: true, updated_at: now })
    .eq('id', configId)
    .eq('account_id', accountId);
  if (setErr) return { ok: false, error: setErr.message };

  return { ok: true };
}

export async function updateWhatsAppConfigRow(
  supabase: SupabaseClient,
  accountId: string,
  configId: string,
  body: Record<string, unknown>,
) {
  const { data: existing, error: lookupErr } = await supabase
    .from('whatsapp_config')
    .select('*')
    .eq('id', configId)
    .eq('account_id', accountId)
    .maybeSingle();

  if (lookupErr) {
    return NextResponse.json({ error: t('whatsappConfig.fetchFailed') }, { status: 500 });
  }
  if (!existing) {
    return NextResponse.json({ error: 'WhatsApp number not found' }, { status: 404 });
  }

  const current = existing as WhatsAppConfigRow;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (typeof body.label === 'string') {
    const trimmed = body.label.trim();
    if (!trimmed) {
      return NextResponse.json({ error: 'Label cannot be empty' }, { status: 400 });
    }
    patch.label = trimmed;
  }

  if (typeof body.is_active === 'boolean') {
    patch.is_active = body.is_active;
  }

  if (typeof body.mirror_inbound_media === 'boolean') {
    patch.mirror_inbound_media = body.mirror_inbound_media;
  }

  if (body.app_id !== undefined) {
    if (body.app_id === null || body.app_id === '') {
      patch.app_id = null;
    } else if (typeof body.app_id === 'string' && isNumericMetaId(body.app_id.trim())) {
      patch.app_id = body.app_id.trim();
    } else {
      return NextResponse.json(
        { error: 'Meta App ID must contain only numeric digits', field: 'app_id' },
        { status: 400 },
      );
    }
  }

  // Credential update path (only when any credential field is supplied)
  const hasCredentialUpdate =
    body.phone_number_id !== undefined ||
    body.waba_id !== undefined ||
    (typeof body.access_token === 'string' && body.access_token.trim().length > 0) ||
    (typeof body.verify_token === 'string' && body.verify_token.trim().length > 0) ||
    (typeof body.app_secret === 'string' && body.app_secret.trim().length > 0) ||
    (typeof body.pin === 'string' && body.pin.trim().length > 0);

  let registrationError: string | null = null;
  let registrationMeta: ReturnType<typeof metaErrorPayload> | null = null;
  let phoneInfo: Awaited<ReturnType<typeof verifyPhoneNumber>> | undefined;

  if (hasCredentialUpdate) {
    const phoneNumberId =
      typeof body.phone_number_id === 'string' && body.phone_number_id.trim()
        ? body.phone_number_id.trim()
        : current.phone_number_id;

    const wabaId =
      body.waba_id === null
        ? null
        : typeof body.waba_id === 'string'
          ? body.waba_id.trim() || null
          : (current.waba_id ?? null);

    if (!isNumericMetaId(phoneNumberId)) {
      return NextResponse.json(
        { error: t('whatsappConfig.phoneIdDigits'), field: 'phone_number_id' },
        { status: 400 },
      );
    }
    if (wabaId && !isNumericMetaId(wabaId)) {
      return NextResponse.json(
        { error: t('whatsappConfig.wabaIdDigits'), field: 'waba_id' },
        { status: 400 },
      );
    }

    const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
    if (pin && !/^\d{6}$/.test(pin)) {
      return NextResponse.json({ error: t('whatsappConfig.pinDigits') }, { status: 400 });
    }

    // Check global phone_number_id uniqueness if changed
    if (phoneNumberId !== current.phone_number_id) {
      const { data: claimed, error: claimedErr } = await getWhatsAppAdminClient()
        .from('whatsapp_config')
        .select('id, account_id')
        .eq('phone_number_id', phoneNumberId)
        .neq('id', configId)
        .maybeSingle();

      if (claimedErr) {
        return NextResponse.json({ error: t('whatsappConfig.validateFailed') }, { status: 500 });
      }
      if (claimed) {
        return NextResponse.json(
          { error: t('whatsappConfig.numberLinkedElsewhere') },
          { status: 409 },
        );
      }
    }

    let plainAccessToken: string;
    const rawNewToken =
      typeof body.access_token === 'string' ? body.access_token.trim() : '';
    if (rawNewToken) {
      plainAccessToken = rawNewToken;
    } else {
      try {
        plainAccessToken = decrypt(current.access_token);
      } catch {
        return NextResponse.json(
          { error: t('whatsappConfig.tokenCorrupted') },
          { status: 400 },
        );
      }
    }

    const metaCtx: MetaErrorContext = { phoneNumberId, wabaId };

    try {
      phoneInfo = await verifyPhoneNumber({
        phoneNumberId,
        accessToken: plainAccessToken,
      });
    } catch (err) {
      return metaFailure(err, 'verify_number', metaCtx);
    }

    if (wabaId) {
      let wabaNumbers;
      try {
        wabaNumbers = await listWabaPhoneNumbers({
          wabaId,
          accessToken: plainAccessToken,
        });
      } catch (err) {
        return metaFailure(err, 'waba_phone_numbers', metaCtx);
      }
      if (!phoneNumberBelongsToWaba(wabaNumbers, phoneNumberId)) {
        return NextResponse.json(
          {
            error: describeWabaPhoneMismatch(wabaNumbers, phoneNumberId, wabaId),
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

    try {
      patch.access_token = rawNewToken ? encrypt(rawNewToken) : current.access_token;
      patch.verify_token = resolveVerifyTokenForSave(
        typeof body.verify_token === 'string' ? body.verify_token : undefined,
        current.verify_token ?? null,
      );
      if (body.app_secret === null) {
        patch.app_secret = null;
      } else if (typeof body.app_secret === 'string' && body.app_secret.trim().length > 0) {
        patch.app_secret = encrypt(body.app_secret.trim());
      }
    } catch {
      return NextResponse.json({ error: t('whatsappConfig.encryptFailed') }, { status: 500 });
    }

    let registeredAt = current.registered_at ?? null;
    if (pin || !registeredAt || phoneNumberId !== current.phone_number_id) {
      if (!pin) {
        registeredAt = registeredAt ?? new Date().toISOString();
      } else {
        try {
          await registerPhoneNumber({
            phoneNumberId,
            accessToken: plainAccessToken,
            pin,
          });
          registeredAt = new Date().toISOString();
        } catch (err) {
          const explained = explainMetaError(err, 'register', metaCtx);
          registrationError = explained.summary;
          registrationMeta = metaErrorPayload(explained);
        }
      }
    }

    let subscribedAppsAt = current.subscribed_apps_at ?? null;
    if (wabaId) {
      try {
        await subscribeWabaToApp({ wabaId, accessToken: plainAccessToken });
        subscribedAppsAt = new Date().toISOString();
      } catch (err) {
        return metaFailure(err, 'subscribe_waba', metaCtx);
      }
    }

    patch.phone_number_id = phoneNumberId;
    patch.waba_id = wabaId;
    patch.display_phone_number =
      phoneInfo.display_phone_number ?? current.display_phone_number ?? null;
    patch.status = registrationError ? 'disconnected' : 'connected';
    patch.connected_at = registrationError ? null : new Date().toISOString();
    patch.registered_at = registrationError ? null : registeredAt;
    patch.subscribed_apps_at = subscribedAppsAt;
    patch.last_registration_error = registrationError;
  }

  // Handle setting default atomically BEFORE/AFTER field updates.
  const shouldSetDefault = body.is_default === true;
  if (shouldSetDefault) {
    patch.is_active = true;
  }

  const { data: updated, error: updateErr } = await supabase
    .from('whatsapp_config')
    .update(patch)
    .eq('id', configId)
    .eq('account_id', accountId)
    .select('*')
    .single();

  if (updateErr || !updated) {
    console.error('Error updating whatsapp_config:', updateErr);
    return NextResponse.json({ error: t('whatsappConfig.updateFailed') }, { status: 500 });
  }

  let finalRow = updated as WhatsAppConfigRow;
  if (shouldSetDefault && !finalRow.is_default) {
    const defRes = await setDefaultConfig(supabase, accountId, configId);
    if (!defRes.ok) {
      return NextResponse.json(
        { error: defRes.error || t('whatsappConfig.updateFailed') },
        { status: 500 },
      );
    }
    finalRow = { ...finalRow, is_default: true, is_active: true };
  }

  return NextResponse.json({
    success: !registrationError,
    config: toPublicWhatsAppConfig(finalRow),
    ...(registrationError
      ? { registration_error: registrationError, error: registrationError, meta: registrationMeta }
      : {}),
    ...(phoneInfo ? { phone_info: phoneInfo } : {}),
  });
}

export async function deleteWhatsAppConfigRow(
  supabase: SupabaseClient,
  accountId: string,
  configId: string,
) {
  const { data: target, error: findErr } = await supabase
    .from('whatsapp_config')
    .select('id, is_default')
    .eq('id', configId)
    .eq('account_id', accountId)
    .maybeSingle();

  if (findErr) {
    return NextResponse.json({ error: t('whatsappConfig.deleteFailed') }, { status: 500 });
  }
  if (!target) {
    return NextResponse.json({ error: 'WhatsApp number not found' }, { status: 404 });
  }

  const { error: deleteErr } = await supabase
    .from('whatsapp_config')
    .delete()
    .eq('id', configId)
    .eq('account_id', accountId);

  if (deleteErr) {
    console.error('Error deleting whatsapp_config:', deleteErr);
    return NextResponse.json({ error: t('whatsappConfig.deleteFailed') }, { status: 500 });
  }

  let promotedDefaultId: string | null = null;
  if (target.is_default) {
    const { data: remaining } = await supabase
      .from('whatsapp_config')
      .select('id, is_active, created_at')
      .eq('account_id', accountId);

    const rows = (Array.isArray(remaining) ? remaining : []) as {
      id: string;
      is_active?: boolean | null;
      created_at?: string | null;
    }[];
    rows.sort((a, b) => {
      const actDiff = Number(b.is_active !== false) - Number(a.is_active !== false);
      if (actDiff !== 0) return actDiff;
      return (a.created_at ?? '').localeCompare(b.created_at ?? '');
    });

    if (rows[0]?.id) {
      const res = await setDefaultConfig(supabase, accountId, rows[0].id);
      if (res.ok) promotedDefaultId = rows[0].id;
    }
  }

  return NextResponse.json({ success: true, promoted_default_id: promotedDefaultId });
}
