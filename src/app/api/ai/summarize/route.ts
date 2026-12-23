import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { runSummarizeConversation } from '@/lib/ai/intelligence-server';
import { AiError } from '@/lib/ai/types';

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as { conversationId?: string } | null;
    const conversationId = body?.conversationId?.trim() ?? '';
    if (!conversationId) {
      return NextResponse.json({ error: 'conversationId is required' }, { status: 400 });
    }

    const { data: conv } = await supabase
      .from('conversations')
      .select('id')
      .eq('id', conversationId)
      .eq('account_id', accountId)
      .maybeSingle();

    if (!conv) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const summary = await runSummarizeConversation({
      db: supabase,
      adminDb: supabaseAdmin(),
      accountId,
      conversationId,
      mode: 'draft',
    });

    return NextResponse.json({
      success: true,
      ai_summary: summary.summary,
      ai_summary_next_action: summary.nextAction,
      ai_sentiment: summary.sentiment,
      ai_summary_updated_at: summary.updatedAt,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      return toErrorResponse(err);
    }
    if (err instanceof AiError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to summarize conversation' },
      { status: 500 },
    );
  }
}
