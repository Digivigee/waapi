import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { runExtractDealFromConversation } from '@/lib/ai/intelligence-server';
import { AiError } from '@/lib/ai/types';

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as {
      conversationId?: string;
      create?: boolean;
      forceCreate?: boolean;
      title?: string;
      estimatedValue?: number;
      currency?: string;
      stageId?: string | null;
      summary?: string;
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

    const outcome = await runExtractDealFromConversation({
      db: supabase,
      adminDb: supabaseAdmin(),
      accountId,
      conversationId,
      contactId: conv.contact_id as string,
      actorUserId: userId,
      create: body?.create === true,
      forceCreate: body?.forceCreate === true,
      override: body?.title
        ? {
            title: body.title,
            estimatedValue: body.estimatedValue,
            currency: body.currency,
            stageId: body.stageId,
            summary: body.summary,
          }
        : undefined,
      mode: 'draft',
    });

    return NextResponse.json({
      success: true,
      ...outcome,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      return toErrorResponse(err);
    }
    if (err instanceof AiError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to extract deal' },
      { status: 500 },
    );
  }
}
