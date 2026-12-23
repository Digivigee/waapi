import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { decrypt } from '@/lib/whatsapp/encryption';
import { getPhoneNumberHealth } from '@/lib/whatsapp/meta-api';
import {
  parseMessagingLimit,
  parseQualityRating,
  type PhoneHealth,
} from '@/lib/whatsapp/phone-health';
import {
  resolveWhatsAppConfig,
  type WhatsAppConfigRow,
} from '@/lib/whatsapp/resolve-config';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';

const CACHE_HEADERS = { 'Cache-Control': 'private, max-age=300' };

function reply(body: PhoneHealth | { numbers: Array<PhoneHealth & { id: string; label: string; phoneNumberId: string }> }) {
  return NextResponse.json(body, { headers: CACHE_HEADERS });
}

const EMPTY: Omit<PhoneHealth, 'state'> = {
  displayPhoneNumber: null,
  quality: 'UNKNOWN',
  limit: null,
};

async function checkSingleHealth(config: WhatsAppConfigRow | null): Promise<PhoneHealth> {
  if (!config || config.status !== 'connected' || config.is_active === false || !config.phone_number_id) {
    return { state: 'disconnected', ...EMPTY };
  }
  try {
    const info = await getPhoneNumberHealth({
      phoneNumberId: config.phone_number_id,
      accessToken: decrypt(config.access_token),
    });
    return {
      state: 'connected',
      displayPhoneNumber: info.display_phone_number ?? config.display_phone_number ?? null,
      quality: parseQualityRating(info.quality_rating),
      limit: parseMessagingLimit(info.whatsapp_business_manager_messaging_limit),
    };
  } catch (err) {
    console.error('[whatsapp/health] lookup failed:', err instanceof Error ? err.message : err);
    return { state: 'unavailable', ...EMPTY };
  }
}

export async function GET(request?: Request) {
  try {
    const { supabase, accountId, userId } = await getCurrentAccount();

    const limit = checkRateLimit(`whatsapp-health:${userId}`, RATE_LIMITS.whatsappHealth);
    if (!limit.success) return rateLimitResponse(limit);

    const url = request ? new URL(request.url) : null;
    const configId = url?.searchParams.get('configId')?.trim() || null;
    const all = url?.searchParams.get('all') === 'true';

    if (all) {
      const { data: rows } = await supabase
        .from('whatsapp_config')
        .select('*')
        .eq('account_id', accountId);
      const list = (Array.isArray(rows) ? rows : rows ? [rows] : []) as WhatsAppConfigRow[];
      const numbers = await Promise.all(
        list.map(async (cfg) => ({
          id: cfg.id,
          label: cfg.label?.trim() || 'Primary',
          phoneNumberId: cfg.phone_number_id,
          ...(await checkSingleHealth(cfg)),
        })),
      );
      return reply({ numbers });
    }

    const config = await resolveWhatsAppConfig(supabase, accountId, {
      configId,
      requireActive: !configId,
    });

    return reply(await checkSingleHealth(config));
  } catch (err) {
    return toErrorResponse(err);
  }
}
