import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { generateAccountDigest } from '@/lib/analytics/server';

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const url = new URL(request.url);
    const periodType = url.searchParams.get('periodType');

    let query = supabase
      .from('digest_reports')
      .select('*')
      .eq('account_id', accountId)
      .order('period_start', { ascending: false })
      .limit(30);

    if (periodType === 'daily' || periodType === 'weekly') {
      query = query.eq('period_type', periodType);
    }

    const { data, error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ digests: data ?? [] });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const body = (await request.json().catch(() => ({}))) as {
      periodType?: 'daily' | 'weekly';
      days?: number;
    };

    const periodType = body.periodType === 'weekly' ? 'weekly' : 'daily';
    const now = new Date();
    const days =
      typeof body.days === 'number' && Number.isFinite(body.days) && body.days >= 1 && body.days <= 90
        ? Math.floor(body.days)
        : periodType === 'weekly'
          ? 7
          : 1;
    const periodStart = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    const result = await generateAccountDigest({
      db: supabase,
      accountId,
      periodType,
      periodStart,
      periodEnd: now,
      notifyAdmins: false,
    });

    const { data: digest } = result.id
      ? await supabase.from('digest_reports').select('*').eq('id', result.id).maybeSingle()
      : { data: null };

    return NextResponse.json(
      {
        success: true,
        digest: digest ?? {
          period_type: periodType,
          period_start: periodStart.toISOString(),
          period_end: now.toISOString(),
          metrics: result.metrics,
        },
        created: result.created,
      },
      { status: result.created ? 201 : 200 },
    );
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
