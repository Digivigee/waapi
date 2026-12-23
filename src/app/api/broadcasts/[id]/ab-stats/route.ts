import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { computeAbStats } from '@/lib/campaigns/powerups';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');

    const { data: broadcast, error: bcError } = await supabase
      .from('broadcasts')
      .select(
        'id, name, template_name, template_language, ab_test_enabled, ab_split_percent, variant_b_template_name, variant_b_template_language, ab_winner_variant',
      )
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (bcError) {
      return NextResponse.json({ error: bcError.message }, { status: 500 });
    }
    if (!broadcast) {
      return NextResponse.json({ error: 'Broadcast not found' }, { status: 404 });
    }

    const { data: recipients, error: recError } = await supabase
      .from('broadcast_recipients')
      .select('ab_variant, status, replied_at')
      .eq('broadcast_id', id);

    if (recError) {
      return NextResponse.json({ error: recError.message }, { status: 500 });
    }

    const summary = computeAbStats(recipients ?? []);

    // Persist computed winner if broadcast has A/B enabled and we have clear non-tie winner
    if (
      broadcast.ab_test_enabled &&
      (summary.winner === 'A' || summary.winner === 'B') &&
      broadcast.ab_winner_variant !== summary.winner
    ) {
      await supabase
        .from('broadcasts')
        .update({ ab_winner_variant: summary.winner })
        .eq('id', id)
        .eq('account_id', accountId);
    }

    return NextResponse.json({
      broadcastId: broadcast.id,
      abTestEnabled: Boolean(broadcast.ab_test_enabled),
      splitPercent: broadcast.ab_split_percent ?? 50,
      variantATemplate: broadcast.template_name,
      variantBTemplate: broadcast.variant_b_template_name ?? null,
      ...summary,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load A/B stats' },
      { status: 500 },
    );
  }
}
