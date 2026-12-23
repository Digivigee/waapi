import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import {
  DEFAULT_BUSINESS_HOURS_SCHEDULE,
  DEFAULT_CSAT_PROMPT,
  DEFAULT_OOO_MESSAGE,
  WEEKDAYS,
  isValidTimeZone,
  parseTimeToMinutes,
  type BusinessHoursSchedule,
} from '@/lib/inbox/productivity';
import { loadEffectiveInboxSettings } from '@/lib/inbox/productivity-server';

function sanitizeSchedule(raw: unknown): BusinessHoursSchedule {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out = {} as BusinessHoursSchedule;
  for (const day of WEEKDAYS) {
    const def = DEFAULT_BUSINESS_HOURS_SCHEDULE[day];
    const entry = src[day] && typeof src[day] === 'object' ? (src[day] as Record<string, unknown>) : {};
    const start = typeof entry.start === 'string' && parseTimeToMinutes(entry.start) !== null ? entry.start.trim() : def.start;
    const end = typeof entry.end === 'string' && parseTimeToMinutes(entry.end) !== null ? entry.end.trim() : def.end;
    out[day] = {
      enabled: typeof entry.enabled === 'boolean' ? entry.enabled : def.enabled,
      start,
      end,
    };
  }
  return out;
}

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount();
    const url = new URL(request.url);
    const configId = url.searchParams.get('configId') || url.searchParams.get('whatsapp_config_id') || null;
    const settings = await loadEffectiveInboxSettings(supabase, accountId, configId);
    return NextResponse.json({ settings });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    console.error('[GET /api/settings/inbox] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const whatsappConfigId =
      typeof body.whatsapp_config_id === 'string' && body.whatsapp_config_id.trim()
        ? body.whatsapp_config_id.trim()
        : null;

    if (whatsappConfigId) {
      const { data: cfg } = await supabase
        .from('whatsapp_config')
        .select('id')
        .eq('id', whatsappConfigId)
        .eq('account_id', accountId)
        .maybeSingle();
      if (!cfg) {
        return NextResponse.json({ error: 'WhatsApp number not found in this account' }, { status: 404 });
      }
    }

    const slaMinutes = Number(body.sla_first_response_minutes ?? 15);
    if (!Number.isInteger(slaMinutes) || slaMinutes < 1 || slaMinutes > 10080) {
      return NextResponse.json(
        { error: 'sla_first_response_minutes must be an integer between 1 and 10080' },
        { status: 400 },
      );
    }

    const oooCooldown = Number(body.ooo_cooldown_hours ?? 12);
    if (!Number.isInteger(oooCooldown) || oooCooldown < 1 || oooCooldown > 168) {
      return NextResponse.json(
        { error: 'ooo_cooldown_hours must be an integer between 1 and 168' },
        { status: 400 },
      );
    }

    const timezone =
      typeof body.business_hours_timezone === 'string' && body.business_hours_timezone.trim()
        ? body.business_hours_timezone.trim()
        : 'Asia/Kolkata';
    if (!isValidTimeZone(timezone)) {
      return NextResponse.json(
        { error: `Invalid timezone: ${timezone}` },
        { status: 400 },
      );
    }

    const payload = {
      account_id: accountId,
      whatsapp_config_id: whatsappConfigId,
      round_robin_enabled: Boolean(body.round_robin_enabled),
      sla_enabled: Boolean(body.sla_enabled),
      sla_first_response_minutes: slaMinutes,
      business_hours_enabled: Boolean(body.business_hours_enabled),
      business_hours_timezone: timezone,
      business_hours_schedule: sanitizeSchedule(body.business_hours_schedule),
      ooo_message:
        typeof body.ooo_message === 'string' ? body.ooo_message.trim() || null : DEFAULT_OOO_MESSAGE,
      ooo_cooldown_hours: oooCooldown,
      csat_enabled: Boolean(body.csat_enabled),
      csat_prompt_text:
        typeof body.csat_prompt_text === 'string' && body.csat_prompt_text.trim()
          ? body.csat_prompt_text.trim()
          : DEFAULT_CSAT_PROMPT,
      updated_at: new Date().toISOString(),
    };

    // Match the partial unique index manually so both NULL and non-NULL overrides work cleanly.
    const existingQuery = supabase
      .from('inbox_settings')
      .select('id')
      .eq('account_id', accountId);
    const { data: existing } = whatsappConfigId
      ? await existingQuery.eq('whatsapp_config_id', whatsappConfigId).maybeSingle()
      : await existingQuery.is('whatsapp_config_id', null).maybeSingle();

    const { data: saved, error } = existing?.id
      ? await supabase
          .from('inbox_settings')
          .update(payload)
          .eq('id', existing.id)
          .eq('account_id', accountId)
          .select('*')
          .single()
      : await supabase.from('inbox_settings').insert(payload).select('*').single();

    if (error) {
      console.error('[PUT /api/settings/inbox] save error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ settings: saved });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    console.error('[PUT /api/settings/inbox] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
