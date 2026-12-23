import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { runScoreLeadConversation } from '@/lib/ai/intelligence-server';
import { AiError } from '@/lib/ai/types';

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as {
      conversationId?: string;
      autoTag?: boolean;
    } | null;
    const conversationId = body?.conversationId?.trim() ?? '';
    if (!conversationId) {
      return NextResponse.json({ error: 'conversationId is required' }, { status: 400 });
    }

    const { data: conv } = await supabase
      .from('conversations')
      .select('id, contact_id')
      .eq('id', conversationId)
      .eq('account_id', accountId)
      .maybeSingle();

    if (!conv || !conv.contact_id) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const scored = await runScoreLeadConversation({
      db: supabase,
      adminDb: supabaseAdmin(),
      accountId,
      conversationId,
      contactId: conv.contact_id as string,
      actorUserId: userId,
      autoTag: body?.autoTag !== false,
      mode: 'draft',
    });

    return NextResponse.json({
      success: true,
      lead_score: scored.score,
      lead_temperature: scored.temperature,
      ai_sentiment: scored.sentiment,
      lead_score_reason: scored.reason,
      lead_scored_at: scored.scoredAt,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      return toErrorResponse(err);
    }
    if (err instanceof AiError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to score lead' },
      { status: 500 },
    );
  }
}
