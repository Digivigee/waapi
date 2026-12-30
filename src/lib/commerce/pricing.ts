export interface LineItemInput {
  product_id?: string | null;
  name: string;
  sku?: string | null;
  quantity: number;
  unit_price: number;
}

export interface ComputedLineItem extends LineItemInput {
  line_total: number;
}

export interface PricingTotals {
  items: ComputedLineItem[];
  subtotal: number;
  discount_amount: number;
  taxable_amount: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculatePricingTotals(params: {
  items: LineItemInput[];
  taxRate?: number;
  discountAmount?: number;
}): PricingTotals {
  const items: ComputedLineItem[] = params.items.map((raw) => {
    const qty = Math.max(0, Number(raw.quantity) || 0);
    const unit = Math.max(0, Number(raw.unit_price) || 0);
    return {
      product_id: raw.product_id ?? null,
      name: raw.name.trim() || 'Item',
      sku: raw.sku ?? null,
      quantity: roundMoney(qty),
      unit_price: roundMoney(unit),
      line_total: roundMoney(qty * unit),
    };
  });

  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.line_total, 0));
  const rawDiscount = Math.max(0, Number(params.discountAmount) || 0);
  const discount_amount = roundMoney(Math.min(rawDiscount, subtotal));
  const taxable_amount = roundMoney(Math.max(0, subtotal - discount_amount));
  const tax_rate = roundMoney(Math.max(0, Math.min(100, Number(params.taxRate) || 0)));
  const tax_amount = roundMoney((taxable_amount * tax_rate) / 100);
  const total_amount = roundMoney(taxable_amount + tax_amount);

  return {
    items,
    subtotal,
    discount_amount,
    taxable_amount,
    tax_rate,
    tax_amount,
    total_amount,
  };
}

export function formatMoney(amount: number | string | null | undefined, currency = 'INR'): string {
  const numeric = Number(amount ?? 0);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${currency} ${safe.toFixed(2)}`;
  }
}

export function formatDocNumber(
  prefix: 'ORD' | 'QTN' | 'INV',
  year: number,
  sequence: number,
): string {
  const seq = String(Math.max(1, Math.floor(sequence))).padStart(4, '0');
  return `${prefix}-${year}-${seq}`;
}

export function nextSequenceFromDocNumbers(
  existing: Array<string | null | undefined>,
  prefix: 'ORD' | 'QTN' | 'INV',
  year: number,
): number {
  const pattern = new RegExp(`^${prefix}-${year}-(\\d+)$`, 'i');
  let max = 0;
  for (const val of existing) {
    if (!val) continue;
    const m = pattern.exec(val.trim());
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max + 1;
}

export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'],
  confirmed: ['confirmed', 'packed', 'shipped', 'delivered', 'cancelled'],
  packed: ['packed', 'shipped', 'delivered', 'cancelled'],
  shipped: ['shipped', 'delivered', 'cancelled'],
  delivered: ['delivered'],
  cancelled: ['cancelled'],
};

export function isValidOrderStatusTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function formatOrderStatusMessage(
  orderNumber: string,
  status: OrderStatus,
  totalAmount?: number,
  currency = 'INR',
): string {
  const totalPart =
    typeof totalAmount === 'number' && Number.isFinite(totalAmount)
      ? ` (Total: ${formatMoney(totalAmount, currency)})`
      : '';
  switch (status) {
    case 'confirmed':
      return `Your order ${orderNumber} has been confirmed!${totalPart} We are preparing it for dispatch.`;
    case 'packed':
      return `Your order ${orderNumber} is packed and ready to ship.${totalPart}`;
    case 'shipped':
      return `Great news! Your order ${orderNumber} has been shipped and is on its way.${totalPart}`;
    case 'delivered':
      return `Your order ${orderNumber} has been delivered. Thank you for shopping with us!`;
    case 'cancelled':
      return `Your order ${orderNumber} has been cancelled. Reply here if you need any help.`;
    default:
      return `Your order ${orderNumber} has been received and is currently pending.${totalPart}`;
  }
}

export interface WhatsAppInboundOrderPayload {
  catalog_id?: string;
  text?: string;
  product_items?: Array<{
    product_retailer_id?: string;
    quantity?: number | string;
    item_price?: number | string;
    currency?: string;
  }>;
}

export interface ParsedInboundOrder {
  catalogId: string | null;
  note: string | null;
  currency: string;
  items: Array<{
    retailerId: string;
    quantity: number;
    unitPrice: number;
    currency: string;
    lineTotal: number;
  }>;
  subtotal: number;
  summaryText: string;
}

export function parseInboundWhatsAppOrder(
  payload: WhatsAppInboundOrderPayload | null | undefined,
): ParsedInboundOrder | null {
  if (!payload || !Array.isArray(payload.product_items) || payload.product_items.length === 0) {
    return null;
  }

  const items = payload.product_items
    .filter((i) => i && typeof i.product_retailer_id === 'string' && i.product_retailer_id.trim())
    .map((i) => {
      const quantity = Math.max(1, Number(i.quantity) || 1);
      const unitPrice = Math.max(0, Number(i.item_price) || 0);
      const currency = (typeof i.currency === 'string' && i.currency.trim() ? i.currency.trim() : 'INR').toUpperCase();
      return {
        retailerId: i.product_retailer_id!.trim(),
        quantity: roundMoney(quantity),
        unitPrice: roundMoney(unitPrice),
        currency,
        lineTotal: roundMoney(quantity * unitPrice),
      };
    });

  if (items.length === 0) return null;

  const currency = items[0].currency || 'INR';
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const lines = items.map(
    (item) => `- ${item.retailerId} × ${item.quantity} @ ${formatMoney(item.unitPrice, item.currency)}`,
  );
  const note = typeof payload.text === 'string' && payload.text.trim() ? payload.text.trim() : null;
  const summaryParts = [
    `🛒 New WhatsApp Order (${items.length} item${items.length === 1 ? '' : 's'})`,
    ...lines,
    `Total: ${formatMoney(subtotal, currency)}`,
  ];
  if (note) summaryParts.push(`Note: ${note}`);

  return {
    catalogId: typeof payload.catalog_id === 'string' ? payload.catalog_id : null,
    note,
    currency,
    items,
    subtotal,
    summaryText: summaryParts.join('\n'),
  };
}

export interface TaskDueFilterable {
  id: string;
  due_at: string;
  status: 'pending' | 'completed' | 'cancelled';
}

export type TaskDueBucket = 'overdue' | 'today' | 'upcoming' | 'completed' | 'cancelled';

export function classifyTaskDueBucket(
  task: Pick<TaskDueFilterable, 'due_at' | 'status'>,
  now: Date = new Date(),
): TaskDueBucket {
  if (task.status === 'completed') return 'completed';
  if (task.status === 'cancelled') return 'cancelled';

  const due = new Date(task.due_at);
  if (Number.isNaN(due.getTime())) return 'upcoming';

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;
  const dueMs = due.getTime();

  if (dueMs < now.getTime() && dueMs < startOfToday) return 'overdue';
  if (dueMs < now.getTime()) return 'overdue';
  if (dueMs <= endOfToday) return 'today';
  return 'upcoming';
}

export function filterTasksByDue<T extends TaskDueFilterable>(
  tasks: T[],
  filter: 'all' | 'overdue' | 'today' | 'upcoming' | 'completed',
  now: Date = new Date(),
): T[] {
  if (filter === 'all') return tasks;
  return tasks.filter((t) => classifyTaskDueBucket(t, now) === filter);
}

function escapeHtml(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface PrintableInvoiceData {
  doc_type: 'quotation' | 'invoice';
  doc_number: string;
  issue_date: string;
  due_date?: string | null;
  status: string;
  business_name?: string | null;
  business_address?: string | null;
  gstin_business?: string | null;
  gstin_customer?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  currency: string;
  line_items: ComputedLineItem[];
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  terms?: string | null;
}

export function renderPrintableInvoiceHtml(data: PrintableInvoiceData): string {
  const title = data.doc_type === 'invoice' ? 'TAX INVOICE' : 'QUOTATION';
  const rowsHtml = data.line_items
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;color:#6b7280;">${idx + 1}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;">
          <div style="font-weight:600;color:#111827;">${escapeHtml(item.name)}</div>
          ${item.sku ? `<div style="font-size:11px;color:#6b7280;">SKU: ${escapeHtml(item.sku)}</div>` : ''}
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;">${item.quantity}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;">${escapeHtml(formatMoney(item.unit_price, data.currency))}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;">${escapeHtml(formatMoney(item.line_total, data.currency))}</td>
      </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title} ${escapeHtml(data.doc_number)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; margin: 0; padding: 32px; background: #f9fafb; }
    .sheet { max-width: 780px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 36px; box-shadow: 0 1px 4px rgba(0,0,0,0.06); }
    .print-btn { background: #10b981; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer; font-weight: 600; margin-bottom: 16px; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; box-shadow: none; padding: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="max-width:780px;margin:0 auto 12px;text-align:right;">
    <button class="print-btn" onclick="window.print()">Download / Print PDF</button>
  </div>
  <div class="sheet">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #10b981;padding-bottom:18px;">
      <div>
        <div style="font-size:22px;font-weight:800;letter-spacing:0.5px;color:#065f46;">${escapeHtml(data.business_name || 'Digivigee API')}</div>
        ${data.business_address ? `<div style="font-size:12px;color:#4b5563;margin-top:4px;white-space:pre-line;">${escapeHtml(data.business_address)}</div>` : ''}
        ${data.gstin_business ? `<div style="font-size:12px;color:#374151;margin-top:6px;"><strong>GSTIN:</strong> ${escapeHtml(data.gstin_business)}</div>` : ''}
      </div>
      <div style="text-align:right;">
        <div style="font-size:20px;font-weight:800;color:#111827;">${title}</div>
        <div style="font-size:13px;font-weight:600;color:#059669;margin-top:4px;">${escapeHtml(data.doc_number)}</div>
        <div style="font-size:12px;color:#4b5563;margin-top:6px;">Issue Date: ${escapeHtml(data.issue_date)}</div>
        ${data.due_date ? `<div style="font-size:12px;color:#4b5563;">Due Date: ${escapeHtml(data.due_date)}</div>` : ''}
        <div style="display:inline-block;margin-top:8px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;text-transform:uppercase;background:#ecfdf5;color:#065f46;">${escapeHtml(data.status)}</div>
      </div>
    </div>

    <div style="margin:20px 0;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#6b7280;font-weight:700;">Bill To</div>
      <div style="font-size:14px;font-weight:600;margin-top:4px;">${escapeHtml(data.customer_name || 'Customer')}</div>
      ${data.customer_phone ? `<div style="font-size:12px;color:#4b5563;">${escapeHtml(data.customer_phone)}</div>` : ''}
      ${data.gstin_customer ? `<div style="font-size:12px;color:#374151;margin-top:2px;"><strong>GSTIN:</strong> ${escapeHtml(data.gstin_customer)}</div>` : ''}
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:12px;">
      <thead>
        <tr style="background:#f3f4f6;text-align:left;">
          <th style="padding:10px 8px;width:40px;">#</th>
          <th style="padding:10px 8px;">Item</th>
          <th style="padding:10px 8px;text-align:right;width:80px;">Qty</th>
          <th style="padding:10px 8px;text-align:right;width:120px;">Unit Price</th>
          <th style="padding:10px 8px;text-align:right;width:130px;">Amount</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div style="display:flex;justify-content:flex-end;margin-top:20px;">
      <div style="width:280px;font-size:13px;">
        <div style="display:flex;justify-content:space-between;padding:4px 0;color:#4b5563;">
          <span>Subtotal</span>
          <span>${escapeHtml(formatMoney(data.subtotal, data.currency))}</span>
        </div>
        ${data.discount_amount > 0 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;color:#059669;"><span>Discount</span><span>-${escapeHtml(formatMoney(data.discount_amount, data.currency))}</span></div>` : ''}
        ${data.tax_rate > 0 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;color:#4b5563;"><span>Tax / GST (${data.tax_rate}%)</span><span>${escapeHtml(formatMoney(data.tax_amount, data.currency))}</span></div>` : ''}
        <div style="display:flex;justify-content:space-between;padding:10px 0;margin-top:6px;border-top:2px solid #111827;font-size:16px;font-weight:800;">
          <span>Total</span>
          <span>${escapeHtml(formatMoney(data.total_amount, data.currency))}</span>
        </div>
      </div>
    </div>

    ${data.terms ? `<div style="margin-top:28px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:12px;color:#4b5563;white-space:pre-line;"><strong>Terms &amp; Conditions</strong><br/>${escapeHtml(data.terms)}</div>` : ''}
  </div>
</body>
</html>`;
}
