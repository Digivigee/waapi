import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { resolveWhatsAppConfig } from '@/lib/whatsapp/resolve-config';
import {
  deleteWhatsAppConfigRow,
  updateWhatsAppConfigRow,
  verifyConfigAgainstMeta,
} from '@/lib/whatsapp/config-ops';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { getT } from '@/lib/i18n/translate';

const t = getT('Api');

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');

    const config = await resolveWhatsAppConfig(supabase, accountId, { configId: id });
    if (!config) {
      return NextResponse.json({ error: 'WhatsApp number not found' }, { status: 404 });
    }

    const result = await verifyConfigAgainstMeta(config);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    console.error('Error in WhatsApp config [id] GET:', error);
    return NextResponse.json({ error: t('common.internalServerError') }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId, userId } = await requireRole('admin');
    const limit = checkRateLimit(`whatsapp-admin:${userId}`, RATE_LIMITS.whatsappAdmin);
    if (!limit.success) return rateLimitResponse(limit);

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    return await updateWhatsAppConfigRow(supabase, accountId, id, body);
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    console.error('Error in WhatsApp config [id] PATCH:', error);
    return NextResponse.json({ error: t('common.internalServerError') }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('admin');
    return await deleteWhatsAppConfigRow(supabase, accountId, id);
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    console.error('Error in WhatsApp config [id] DELETE:', error);
    return NextResponse.json({ error: t('common.internalServerError') }, { status: 500 });
  }
}
