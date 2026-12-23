import type { SupabaseClient } from '@supabase/supabase-js';
import {
  formatDocNumber,
  nextSequenceFromDocNumbers,
  parseInboundWhatsAppOrder,
  type WhatsAppInboundOrderPayload,
} from './pricing';

export async function generateNextDocNumber(
  db: SupabaseClient,
  accountId: string,
  table: 'orders' | 'invoices',
  prefix: 'ORD' | 'QTN' | 'INV',
): Promise<string> {
  const year = new Date().getFullYear();
  const col = table === 'orders' ? 'order_number' : 'doc_number';
  const { data } = await db
    .from(table)
    .select(col)
    .eq('account_id', accountId)
    .like(col, `${prefix}-${year}-%`)
    .order(col, { ascending: false })
    .limit(50);

  const existing = (data ?? []).map((row) => (row as unknown as Record<string, string | null>)[col]);
  const next = nextSequenceFromDocNumbers(existing, prefix, year);
  return formatDocNumber(prefix, year, next);
}

/**
 * Automatically capture an inbound WhatsApp `type === 'order'` message into
 * `orders` + `order_items`, returning the readable order summary for `messages`.
 */
export async function captureInboundWhatsAppOrder(params: {
  db: SupabaseClient;
  accountId: string;
  contactId: string;
  conversationId: string;
  whatsappConfigId: string | null;
  orderPayload: WhatsAppInboundOrderPayload;
}): Promise<{ orderId: string; orderNumber: string; summaryText: string } | null> {
  const parsed = parseInboundWhatsAppOrder(params.orderPayload);
  if (!parsed) return null;

  try {
    const retailerIds = parsed.items.map((i) => i.retailerId);
    const { data: catalogRows } = await params.db
      .from('catalog_products')
      .select('id, retailer_id, name, sku, price')
      .eq('account_id', params.accountId)
      .in('retailer_id', retailerIds);

    const byRetailer = new Map<
      string,
      { id: string; name: string; sku: string | null; price: number }
    >();
    for (const row of catalogRows ?? []) {
      if (row.retailer_id) {
        byRetailer.set(row.retailer_id as string, {
          id: row.id as string,
          name: (row.name as string) || (row.retailer_id as string),
          sku: (row.sku as string | null) ?? null,
          price: Number(row.price) || 0,
        });
      }
    }

    const orderNumber = await generateNextDocNumber(
      params.db,
      params.accountId,
      'orders',
      'ORD',
    );

    const { data: order, error: orderErr } = await params.db
      .from('orders')
      .insert({
        account_id: params.accountId,
        whatsapp_config_id: params.whatsappConfigId,
        contact_id: params.contactId,
        conversation_id: params.conversationId,
        order_number: orderNumber,
        status: 'pending',
        currency: parsed.currency,
        subtotal: parsed.subtotal,
        tax_rate: 0,
        tax_amount: 0,
        discount_amount: 0,
        total_amount: parsed.subtotal,
        notes: parsed.note,
      })
      .select('id, order_number')
      .single();

    if (orderErr || !order) {
      console.error('[webhook/order] failed to create order:', orderErr);
      return null;
    }

    const itemRows = parsed.items.map((item) => {
      const matched = byRetailer.get(item.retailerId);
      const unitPrice = item.unitPrice > 0 ? item.unitPrice : matched?.price ?? 0;
      return {
        account_id: params.accountId,
        order_id: order.id,
        product_id: matched?.id ?? null,
        name: matched?.name ?? item.retailerId,
        sku: matched?.sku ?? item.retailerId,
        quantity: item.quantity,
        unit_price: unitPrice,
        line_total: Math.round(item.quantity * unitPrice * 100) / 100,
      };
    });

    await params.db.from('order_items').insert(itemRows);

    return {
      orderId: order.id as string,
      orderNumber: order.order_number as string,
      summaryText: `${orderNumber}\n${parsed.summaryText}`,
    };
  } catch (err) {
    console.error('[webhook/order] capture error:', err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Scan due `follow_up_tasks` and insert one `task_due` notification per task.
 */
export async function scanAndNotifyDueTasks(
  db: SupabaseClient,
  now: Date = new Date(),
): Promise<number> {
  const nowIso = now.toISOString();
  const { data: dueTasks, error } = await db
    .from('follow_up_tasks')
    .select('id, account_id, contact_id, conversation_id, assigned_to, created_by, title, priority')
    .eq('status', 'pending')
    .is('reminder_sent_at', null)
    .lte('due_at', nowIso)
    .limit(100);

  if (error || !dueTasks || dueTasks.length === 0) return 0;

  let notified = 0;

  for (const task of dueTasks) {
    const { data: claimed } = await db
      .from('follow_up_tasks')
      .update({ reminder_sent_at: nowIso, updated_at: nowIso })
      .eq('id', task.id)
      .is('reminder_sent_at', null)
      .select('id');

    if (!claimed || claimed.length === 0) continue;

    const recipientId =
      (task.assigned_to as string | null) ?? (task.created_by as string | null);
    if (!recipientId) continue;

    const { error: notifErr } = await db.from('notifications').insert({
      account_id: task.account_id,
      user_id: recipientId,
      type: 'task_due',
      conversation_id: (task.conversation_id as string | null) ?? null,
      contact_id: (task.contact_id as string | null) ?? null,
      actor_user_id: null,
      title: `Follow-up task due (${task.priority})`,
      body: task.title as string,
    });

    if (notifErr) {
      console.warn('[tasks/cron] notification insert failed:', notifErr.message);
    } else {
      notified++;
    }
  }

  return notified;
}
