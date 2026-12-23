import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import {
  ORDER_STATUSES,
  formatOrderStatusMessage,
  isValidOrderStatusTransition,
  type OrderStatus,
} from '@/lib/commerce/pricing';
import { sendMessageToConversation } from '@/lib/whatsapp/send-message';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');
    const { data, error } = await supabase
      .from('orders')
      .select('*, contact:contacts(id, name, phone), items:order_items(*)')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    return NextResponse.json({ order: data });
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
    const { supabase, accountId, userId } = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const { data: existing } = await supabase
      .from('orders')
      .select('*')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    let nextStatus: OrderStatus | null = null;

    if (typeof body.status === 'string') {
      if (!(ORDER_STATUSES as readonly string[]).includes(body.status)) {
        return NextResponse.json({ error: 'Invalid order status' }, { status: 400 });
      }
      nextStatus = body.status as OrderStatus;
      if (!isValidOrderStatusTransition(existing.status as OrderStatus, nextStatus)) {
        return NextResponse.json(
          { error: `Cannot change order from ${existing.status} to ${nextStatus}` },
          { status: 400 },
        );
      }
      patch.status = nextStatus;
    }

    if ('notes' in body) {
      patch.notes = typeof body.notes === 'string' ? body.notes.trim() || null : null;
    }
    if ('shipping_address' in body) {
      patch.shipping_address =
        typeof body.shipping_address === 'string' ? body.shipping_address.trim() || null : null;
    }

    const { data: updated, error } = await supabase
      .from('orders')
      .update(patch)
      .eq('id', id)
      .eq('account_id', accountId)
      .select('*, contact:contacts(id, name, phone), items:order_items(*)')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    let notified = false;
    if (body.notifyCustomer === true && nextStatus && updated.conversation_id) {
      try {
        const msgText = formatOrderStatusMessage(
          updated.order_number as string,
          nextStatus,
          Number(updated.total_amount),
          (updated.currency as string) || 'INR',
        );
        await sendMessageToConversation(supabase, accountId, {
          conversationId: updated.conversation_id as string,
          whatsappConfigId: (updated.whatsapp_config_id as string | null) ?? null,
          messageType: 'text',
          contentText: msgText,
          senderId: userId,
        });
        notified = true;
      } catch (err) {
        console.warn('[PATCH /api/commerce/orders/[id]] notify failed:', err instanceof Error ? err.message : err);
      }
    }

    return NextResponse.json({ order: updated, notified });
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
      .from('orders')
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
