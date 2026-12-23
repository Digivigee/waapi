import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { normalizeInboundLeadPayload } from '@/lib/integrations/phase8';
import { getAccountIntegration } from '@/lib/integrations/server';
import { computeNextDripSendAt } from '@/lib/campaigns/powerups';
import { normalizeKey } from '@/lib/contacts/dedupe';

function tokenMatches(supplied: string, expected: string): boolean {
  if (!supplied || !expected) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (provider !== 'google_sheets' && provider !== 'meta_lead_ads') {
    return NextResponse.json({ error: 'Unsupported lead provider' }, { status: 400 });
  }

  const url = new URL(request.url);
  const accountId = url.searchParams.get('accountId')?.trim() || request.headers.get('x-account-id')?.trim() || '';
  const token =
    url.searchParams.get('token')?.trim() ||
    request.headers.get('x-webhook-token')?.trim() ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ||
    '';

  if (!accountId || !token) {
    return NextResponse.json({ error: 'Missing accountId or webhook token' }, { status: 401 });
  }

  const admin = supabaseAdmin();
  const integration = await getAccountIntegration(admin, accountId, provider);
  if (!integration?.isEnabled) {
    return NextResponse.json({ error: `${provider} integration is disabled or not configured` }, { status: 404 });
  }

  const expectedToken = integration.credentials.webhook_token || '';
  if (!tokenMatches(token, expectedToken)) {
    return NextResponse.json({ error: 'Invalid webhook token' }, { status: 401 });
  }

  const rawPayload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const lead = normalizeInboundLeadPayload(provider, rawPayload);
  if (!lead) {
    await admin.from('external_lead_imports').insert({
      account_id: accountId,
      provider,
      raw_payload: rawPayload ?? {},
      status: 'failed',
      error_message: 'Missing valid phone number in payload',
    });
    return NextResponse.json({ error: 'Payload must include a valid phone number' }, { status: 400 });
  }

  // Upsert/dedupe contact by normalized phone
  const phoneKey = normalizeKey(lead.phone);
  const { data: existing } = await admin
    .from('contacts')
    .select('id, name, email')
    .eq('account_id', accountId)
    .eq('phone_normalized', phoneKey)
    .maybeSingle();

  let contactId = existing?.id as string | undefined;
  if (!contactId) {
    const { data: owner } = await admin
      .from('accounts')
      .select('owner_user_id')
      .eq('id', accountId)
      .maybeSingle();

    const { data: created, error: createErr } = await admin
      .from('contacts')
      .insert({
        account_id: accountId,
        user_id: (owner?.owner_user_id as string) ?? null,
        name: lead.name,
        phone: lead.phone,
        email: lead.email,
        lead_source: provider,
      })
      .select('id')
      .single();

    if (createErr || !created) {
      await admin.from('external_lead_imports').insert({
        account_id: accountId,
        provider,
        external_lead_id: lead.externalLeadId,
        raw_payload: rawPayload ?? {},
        status: 'failed',
        error_message: createErr?.message ?? 'Failed to insert contact',
      });
      return NextResponse.json({ error: createErr?.message ?? 'Contact insert failed' }, { status: 500 });
    }
    contactId = created.id as string;
  }

  await admin.from('external_lead_imports').insert({
    account_id: accountId,
    provider,
    external_lead_id: lead.externalLeadId,
    contact_id: contactId,
    raw_payload: rawPayload ?? {},
    status: 'imported',
  });

  // Optional auto-enrollment into configured drip campaign
  const defaultDripId =
    typeof integration.config.default_drip_campaign_id === 'string'
      ? integration.config.default_drip_campaign_id.trim()
      : '';
  if (defaultDripId && contactId) {
    const { data: steps } = await admin
      .from('drip_steps')
      .select('step_order, delay_minutes')
      .eq('campaign_id', defaultDripId);
    const first = computeNextDripSendAt(steps ?? [], 0, new Date());
    if (first) {
      try {
        await admin.from('drip_enrollments').insert({
          account_id: accountId,
          campaign_id: defaultDripId,
          contact_id: contactId,
          current_step_order: 0,
          next_send_at: first.nextSendAt,
          status: 'active',
        });
      } catch {
        // Ignore duplicate active enrollment
      }
    }
  }

  return NextResponse.json({ success: true, contactId, source: provider });
}
