import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { sendCsatSurveyIfEligible } from '@/lib/inbox/productivity-server';
import type { ConversationStatus } from '@/types';

const ALLOWED: ReadonlySet<string> = new Set(['open', 'pending', 'closed']);

async function updateStatus(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as { status?: string } | null;
    const rawStatus = body?.status === 'resolved' ? 'closed' : body?.status;

    if (!rawStatus || !ALLOWED.has(rawStatus)) {
      return NextResponse.json(
        { error: "status must be 'open', 'pending', or 'closed'" },
        { status: 400 },
      );
    }

    const nextStatus = rawStatus as ConversationStatus;

    const { data: before } = await supabase
      .from('conversations')
      .select('id, status')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (!before) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const { data: updated, error } = await supabase
      .from('conversations')
      .update({
        status: nextStatus,
        closed_at: nextStatus === 'closed' ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('account_id', accountId)
      .select('id, status, csat_requested_at')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    let csat = { sent: false } as { sent: boolean; reason?: string };
    if (nextStatus === 'closed' && before.status !== 'closed') {
      csat = await sendCsatSurveyIfEligible({
        db: supabaseAdmin(),
        accountId,
        conversationId: id,
      });
    }

    return NextResponse.json({
      conversation: updated,
      csat,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return updateStatus(request, context);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return updateStatus(request, context);
}
