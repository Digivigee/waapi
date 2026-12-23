import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { computeNextDripSendAt } from '@/lib/campaigns/powerups';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as {
      contact_ids?: string[];
      tag_id?: string | null;
      whatsapp_config_id?: string | null;
    } | null;

    const { data: campaign } = await supabase
      .from('drip_campaigns')
      .select('id, whatsapp_config_id, steps:drip_steps(step_order, delay_minutes)')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (!campaign) {
      return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    }

    const steps = Array.isArray(campaign.steps) ? campaign.steps : [];
    const first = computeNextDripSendAt(steps, 0, new Date());
    if (!first) {
      return NextResponse.json(
        { error: 'Add at least one step to the campaign before enrolling contacts' },
        { status: 400 },
      );
    }

    const contactIdSet = new Set<string>();
    if (Array.isArray(body?.contact_ids)) {
      for (const cid of body.contact_ids) {
        if (typeof cid === 'string' && cid.trim()) contactIdSet.add(cid.trim());
      }
    }
    if (typeof body?.tag_id === 'string' && body.tag_id.trim()) {
      const { data: tagged } = await supabase
        .from('contact_tags')
        .select('contact_id')
        .eq('tag_id', body.tag_id.trim());
      for (const row of tagged ?? []) {
        if (row.contact_id) contactIdSet.add(row.contact_id as string);
      }
    }

    if (contactIdSet.size === 0) {
      return NextResponse.json({ error: 'No contacts selected to enroll' }, { status: 400 });
    }

    const configId =
      body?.whatsapp_config_id?.trim() ||
      (campaign.whatsapp_config_id as string | null) ||
      null;

    // Skip contacts that already have an active enrollment in this campaign
    const { data: existingActive } = await supabase
      .from('drip_enrollments')
      .select('contact_id')
      .eq('campaign_id', id)
      .eq('status', 'active')
      .in('contact_id', [...contactIdSet]);

    const alreadyEnrolled = new Set(
      (existingActive ?? []).map((r) => r.contact_id as string),
    );
    const toEnroll = [...contactIdSet].filter((cid) => !alreadyEnrolled.has(cid));

    if (toEnroll.length === 0) {
      return NextResponse.json({ enrolled: 0, skipped: contactIdSet.size });
    }

    const rows = toEnroll.map((contactId) => ({
      account_id: accountId,
      campaign_id: id,
      contact_id: contactId,
      whatsapp_config_id: configId,
      current_step_order: 0,
      next_send_at: first.nextSendAt,
      status: 'active',
    }));

    const { error } = await supabase.from('drip_enrollments').insert(rows);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      { enrolled: toEnroll.length, skipped: alreadyEnrolled.size },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
