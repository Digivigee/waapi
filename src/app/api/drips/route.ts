import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const [{ data: campaigns, error }, { data: enrollments }] = await Promise.all([
      supabase
        .from('drip_campaigns')
        .select('*, steps:drip_steps(*)')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false }),
      supabase
        .from('drip_enrollments')
        .select('campaign_id, status')
        .eq('account_id', accountId),
    ]);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const statsByCampaign = new Map<
      string,
      { total: number; active: number; completed: number; stopped_reply: number; cancelled: number; failed: number }
    >();
    for (const e of enrollments ?? []) {
      const cid = e.campaign_id as string;
      const bucket = statsByCampaign.get(cid) ?? {
        total: 0,
        active: 0,
        completed: 0,
        stopped_reply: 0,
        cancelled: 0,
        failed: 0,
      };
      bucket.total++;
      const st = e.status as keyof typeof bucket;
      if (st in bucket) bucket[st]++;
      statsByCampaign.set(cid, bucket);
    }

    const enriched = (campaigns ?? []).map((c) => ({
      ...c,
      steps: Array.isArray(c.steps)
        ? [...c.steps].sort((a, b) => Number(a.step_order) - Number(b.step_order))
        : [],
      stats: statsByCampaign.get(c.id as string) ?? {
        total: 0,
        active: 0,
        completed: 0,
        stopped_reply: 0,
        cancelled: 0,
        failed: 0,
      },
    }));

    return NextResponse.json({ campaigns: enriched });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return NextResponse.json({ error: 'Campaign name is required' }, { status: 400 });
    }

    const status =
      body.status === 'active' || body.status === 'paused' ? body.status : 'draft';

    const { data: campaign, error: campErr } = await supabase
      .from('drip_campaigns')
      .insert({
        account_id: accountId,
        whatsapp_config_id:
          typeof body.whatsapp_config_id === 'string' && body.whatsapp_config_id.trim()
            ? body.whatsapp_config_id.trim()
            : null,
        name,
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim()
            : null,
        status,
        stop_on_reply: body.stop_on_reply !== false,
        created_by: userId,
      })
      .select('*')
      .single();

    if (campErr || !campaign) {
      return NextResponse.json({ error: campErr?.message ?? 'Failed to create campaign' }, { status: 500 });
    }

    const rawSteps = Array.isArray(body.steps) ? (body.steps as Array<Record<string, unknown>>) : [];
    let insertedSteps: unknown[] = [];
    if (rawSteps.length > 0) {
      const stepRows = rawSteps.map((s, idx) => ({
        account_id: accountId,
        campaign_id: campaign.id,
        step_order: idx + 1,
        delay_minutes: Math.max(0, Math.floor(Number(s.delay_minutes ?? 0) || 0)),
        message_type: s.message_type === 'text' ? 'text' : 'template',
        template_name:
          typeof s.template_name === 'string' && s.template_name.trim()
            ? s.template_name.trim()
            : null,
        template_language:
          typeof s.template_language === 'string' && s.template_language.trim()
            ? s.template_language.trim()
            : 'en',
        template_params: Array.isArray(s.template_params) ? s.template_params.map(String) : [],
        body: typeof s.body === 'string' && s.body.trim() ? s.body.trim() : null,
      }));
      const { data } = await supabase.from('drip_steps').insert(stepRows).select('*');
      insertedSteps = data ?? stepRows;
    }

    return NextResponse.json({ campaign: { ...campaign, steps: insertedSteps } }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
