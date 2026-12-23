import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { getAccountQuotas } from '@/lib/subscription/quotas';

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('viewer');
    const snapshot = await getAccountQuotas(supabase, accountId);
    return NextResponse.json(snapshot);
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
