import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');
    const { data, error } = await supabase
      .from('drip_campaigns')
      .select('*, steps:drip_steps(*)')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });

    const steps = Array.isArray(data.steps)
      ? [...data.steps].sort((a, b) => Number(a.step_order) - Number(b.step_order))
      : [];
    return NextResponse.json({ campaign: { ...data, steps } });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if ('description' in body) {
      patch.description = typeof body.description === 'string' ? body.description.trim() || null : null;
    }
    if ('whatsapp_config_id' in body) {
      patch.whatsapp_config_id =
        typeof body.whatsapp_config_id === 'string' && body.whatsapp_config_id.trim()
          ? body.whatsapp_config_id.trim()
          : null;
    }
    if (body.status === 'draft' || body.status === 'active' || body.status === 'paused') {
      patch.status = body.status;
    }
    if (typeof body.stop_on_reply === 'boolean') {
      patch.stop_on_reply = body.stop_on_reply;
    }

    const { data: updated, error } = await supabase
      .from('drip_campaigns')
      .update(patch)
      .eq('id', id)
      .eq('account_id', accountId)
      .select('*')
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!updated) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });

    let steps: unknown[] | undefined;
    if (Array.isArray(body.steps)) {
      await supabase.from('drip_steps').delete().eq('campaign_id', id).eq('account_id', accountId);
      const stepRows = (body.steps as Array<Record<string, unknown>>).map((s, idx) => ({
        account_id: accountId,
        campaign_id: id,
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
      if (stepRows.length > 0) {
        const { data } = await supabase.from('drip_steps').insert(stepRows).select('*');
        steps = data ?? stepRows;
      } else {
        steps = [];
      }
    }

    if (steps === undefined) {
      const { data: existingSteps } = await supabase
        .from('drip_steps')
        .select('*')
        .eq('campaign_id', id)
        .order('step_order', { ascending: true });
      steps = existingSteps ?? [];
    }

    return NextResponse.json({ campaign: { ...updated, steps } });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('agent');
    const { error } = await supabase
      .from('drip_campaigns')
      .delete()
      .eq('id', id)
      .eq('account_id', accountId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
