import type { SupabaseClient } from '@supabase/supabase-js';
import type { WhatsAppConfigSummary } from '@/types';

export interface WhatsAppConfigRow {
  id: string;
  account_id: string;
  user_id: string;
  label?: string | null;
  display_phone_number?: string | null;
  phone_number_id: string;
  waba_id?: string | null;
  access_token: string;
  verify_token?: string | null;
  app_secret?: string | null;
  app_id?: string | null;
  is_default?: boolean | null;
  is_active?: boolean | null;
  status: 'connected' | 'disconnected';
  connected_at?: string | null;
  registered_at?: string | null;
  subscribed_apps_at?: string | null;
  last_registration_error?: string | null;
  mirror_inbound_media?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ResolveWhatsAppConfigOptions {
  /** Explicit whatsapp_config.id requested by caller or stored on parent row. */
  configId?: string | null;
  /** When true, only return rows where `is_active !== false`. */
  requireActive?: boolean;
  /** When true, only return rows where `status === 'connected'`. */
  requireConnected?: boolean;
}

/**
 * Resolve a single `whatsapp_config` row for an account.
 *
 * - If `configId` is provided, returns that exact row (scoped to `accountId`).
 *   Does NOT silently fall back to another number if the requested row does
 *   not exist or violates `requireActive` / `requireConnected`.
 * - Otherwise, prefers the account's `is_default = true` row, then active
 *   connected rows, then oldest created row. Uses `.limit(1)` (never
 *   `.single()`) so accounts with multiple numbers never hit PGRST116.
 */
export async function resolveWhatsAppConfig(
  db: SupabaseClient,
  accountId: string,
  options: ResolveWhatsAppConfigOptions = {},
): Promise<WhatsAppConfigRow | null> {
  const { configId, requireActive = false, requireConnected = false } = options;

  let query = db
    .from('whatsapp_config')
    .select('*')
    .eq('account_id', accountId);

  if (configId) {
    query = query.eq('id', configId);
    if (requireActive) query = query.eq('is_active', true);
    if (requireConnected) query = query.eq('status', 'connected');
    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;
    return data as WhatsAppConfigRow;
  }

  // Fallback path: load account rows in deterministic preference order.
  // Doing the preference sort in JS keeps compatibility with simple mock
  // query builders that don't implement chained multi-column `.order()`.
  const { data, error } = await query;
  if (error || !data) return null;

  const rows = (Array.isArray(data) ? data : [data]) as WhatsAppConfigRow[];
  const eligible = rows.filter((row) => {
    if (requireActive && row.is_active === false) return false;
    if (requireConnected && row.status !== 'connected') return false;
    return true;
  });
  if (eligible.length === 0) return null;

  eligible.sort((a, b) => {
    const defDiff = Number(Boolean(b.is_default)) - Number(Boolean(a.is_default));
    if (defDiff !== 0) return defDiff;
    const actDiff = Number(b.is_active !== false) - Number(a.is_active !== false);
    if (actDiff !== 0) return actDiff;
    const connDiff = Number(b.status === 'connected') - Number(a.status === 'connected');
    if (connDiff !== 0) return connDiff;
    return (a.created_at ?? '').localeCompare(b.created_at ?? '');
  });

  return eligible[0] ?? null;
}

/**
 * Resolve the WhatsApp config belonging to a conversation, falling back to
 * the account's default active number when the conversation has no explicit
 * `whatsapp_config_id` (legacy pre-064 rows).
 */
export async function resolveConversationWhatsAppConfig(
  db: SupabaseClient,
  accountId: string,
  conversationId: string,
): Promise<WhatsAppConfigRow | null> {
  const { data: conv } = await db
    .from('conversations')
    .select('whatsapp_config_id')
    .eq('id', conversationId)
    .eq('account_id', accountId)
    .maybeSingle();

  const configId = (conv?.whatsapp_config_id as string | null | undefined) ?? null;
  if (configId) {
    const exact = await resolveWhatsAppConfig(db, accountId, { configId });
    if (exact) return exact;
  }
  return resolveWhatsAppConfig(db, accountId, { requireActive: true });
}

/**
 * Project a raw `whatsapp_config` row into a safe API summary object.
 * Never leaks raw `access_token`, `verify_token`, or `app_secret`.
 */
export function toPublicWhatsAppConfig(row: WhatsAppConfigRow): WhatsAppConfigSummary {
  const registrationStatus: WhatsAppConfigSummary['registration_status'] =
    row.last_registration_error
      ? 'error'
      : row.registered_at
        ? 'registered'
        : 'pending';

  return {
    id: row.id,
    label: row.label?.trim() || 'Primary',
    display_phone_number: row.display_phone_number ?? null,
    phone_number_id: row.phone_number_id,
    waba_id: row.waba_id ?? null,
    app_id: row.app_id ?? null,
    is_default: Boolean(row.is_default),
    is_active: row.is_active !== false,
    status: row.status === 'connected' ? 'connected' : 'disconnected',
    registration_status: registrationStatus,
    connected_at: row.connected_at ?? null,
    registered_at: row.registered_at ?? null,
    subscribed_apps_at: row.subscribed_apps_at ?? null,
    last_registration_error: row.last_registration_error ?? null,
    mirror_inbound_media: row.mirror_inbound_media !== false,
    has_access_token: Boolean(row.access_token),
    has_verify_token: Boolean(row.verify_token),
    has_app_secret: Boolean(row.app_secret),
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}
