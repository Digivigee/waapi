import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { sendGoogleReviewRequest } from '@/lib/integrations/server';

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as {
      conversationId?: string;
      conversation_id?: string;
      whatsappConfigId?: string | null;
      customUrl?: string | null;
    } | null;

    const conversationId = (body?.conversationId ?? body?.conversation_id ?? '').trim();
    if (!conversationId) {
      return NextResponse.json({ error: 'conversationId is required' }, { status: 400 });
    }

    const result = await sendGoogleReviewRequest({
      db: supabase,
      accountId,
      conversationId,
      whatsappConfigId: body?.whatsappConfigId ?? null,
      senderId: userId,
      customUrl: body?.customUrl ?? null,
    });

    if (!result.sent) {
      return NextResponse.json({ error: result.reason || 'Review URL not configured' }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to send review request' },
      { status: 500 },
    );
  }
}
