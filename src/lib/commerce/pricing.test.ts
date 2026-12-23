import { describe, expect, it } from 'vitest';
import {
  calculatePricingTotals,
  classifyTaskDueBucket,
  filterTasksByDue,
  formatDocNumber,
  formatOrderStatusMessage,
  isValidOrderStatusTransition,
  nextSequenceFromDocNumbers,
  parseInboundWhatsAppOrder,
  renderPrintableInvoiceHtml,
} from './pricing';

describe('calculatePricingTotals', () => {
  it('computes subtotal, discount, GST/tax, and total cleanly', () => {
    const result = calculatePricingTotals({
      items: [
        { name: 'Widget A', quantity: 2, unit_price: 500 },
        { name: 'Service B', quantity: 1, unit_price: 250.5 },
      ],
      discountAmount: 100,
      taxRate: 18,
    });
    expect(result.subtotal).toBe(1250.5);
    expect(result.discount_amount).toBe(100);
    expect(result.taxable_amount).toBe(1150.5);
    expect(result.tax_amount).toBe(207.09);
    expect(result.total_amount).toBe(1357.59);
  });

  it('clamps discount to subtotal so taxable amount never goes negative', () => {
    const result = calculatePricingTotals({
      items: [{ name: 'Sample', quantity: 1, unit_price: 100 }],
      discountAmount: 500,
      taxRate: 18,
    });
    expect(result.discount_amount).toBe(100);
    expect(result.taxable_amount).toBe(0);
    expect(result.tax_amount).toBe(0);
    expect(result.total_amount).toBe(0);
  });
});

describe('document numbering', () => {
  it('formats sequential ORD / QTN / INV numbers', () => {
    expect(formatDocNumber('ORD', 2026, 1)).toBe('ORD-2026-0001');
    expect(formatDocNumber('QTN', 2026, 42)).toBe('QTN-2026-0042');
    expect(formatDocNumber('INV', 2026, 1024)).toBe('INV-2026-1024');
  });

  it('computes next sequence ignoring other prefixes/years', () => {
    expect(
      nextSequenceFromDocNumbers(
        ['ORD-2026-0001', 'ORD-2026-0012', 'ORD-2025-0099', 'INV-2026-0500', null],
        'ORD',
        2026,
      ),
    ).toBe(13);
  });
});

describe('order status transitions and notifications', () => {
  it('allows forward progression and prevents reviving cancelled/delivered orders', () => {
    expect(isValidOrderStatusTransition('pending', 'confirmed')).toBe(true);
    expect(isValidOrderStatusTransition('confirmed', 'shipped')).toBe(true);
    expect(isValidOrderStatusTransition('shipped', 'delivered')).toBe(true);
    expect(isValidOrderStatusTransition('delivered', 'pending')).toBe(false);
    expect(isValidOrderStatusTransition('cancelled', 'confirmed')).toBe(false);
  });

  it('formats customer WhatsApp status notifications', () => {
    expect(formatOrderStatusMessage('ORD-2026-0007', 'shipped', 1500, 'INR')).toContain(
      'ORD-2026-0007',
    );
    expect(formatOrderStatusMessage('ORD-2026-0007', 'cancelled')).toContain('cancelled');
  });
});

describe('parseInboundWhatsAppOrder', () => {
  it('parses Meta order payload into line items and readable summary', () => {
    const parsed = parseInboundWhatsAppOrder({
      catalog_id: 'CAT-1',
      text: 'Deliver after 6pm',
      product_items: [
        { product_retailer_id: 'SKU-101', quantity: 2, item_price: 750, currency: 'INR' },
        { product_retailer_id: 'SKU-202', quantity: 1, item_price: 500, currency: 'INR' },
      ],
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.subtotal).toBe(2000);
    expect(parsed?.items).toHaveLength(2);
    expect(parsed?.summaryText).toContain('SKU-101');
    expect(parsed?.summaryText).toContain('Deliver after 6pm');
  });

  it('returns null when product_items is missing or empty', () => {
    expect(parseInboundWhatsAppOrder(null)).toBeNull();
    expect(parseInboundWhatsAppOrder({ product_items: [] })).toBeNull();
  });
});

describe('follow-up task due filtering', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  const tasks = [
    { id: 'overdue', due_at: '2026-12-22T10:00:00Z', status: 'pending' as const },
    { id: 'today', due_at: '2026-12-22T16:00:00Z', status: 'pending' as const },
    { id: 'upcoming', due_at: '2026-12-25T10:00:00Z', status: 'pending' as const },
    { id: 'done', due_at: '2026-12-20T10:00:00Z', status: 'completed' as const },
  ];

  it('classifies and filters tasks accurately', () => {
    expect(classifyTaskDueBucket(tasks[0], now)).toBe('overdue');
    expect(classifyTaskDueBucket(tasks[1], now)).toBe('today');
    expect(classifyTaskDueBucket(tasks[2], now)).toBe('upcoming');
    expect(classifyTaskDueBucket(tasks[3], now)).toBe('completed');

    expect(filterTasksByDue(tasks, 'overdue', now).map((t) => t.id)).toEqual(['overdue']);
    expect(filterTasksByDue(tasks, 'today', now).map((t) => t.id)).toEqual(['today']);
    expect(filterTasksByDue(tasks, 'upcoming', now).map((t) => t.id)).toEqual(['upcoming']);
    expect(filterTasksByDue(tasks, 'completed', now).map((t) => t.id)).toEqual(['done']);
  });
});

describe('renderPrintableInvoiceHtml', () => {
  it('escapes HTML characters to prevent XSS in printable output', () => {
    const html = renderPrintableInvoiceHtml({
      doc_type: 'invoice',
      doc_number: 'INV-2026-0001',
      issue_date: '2026-12-22',
      status: 'draft',
      business_name: '<script>alert(1)</script>',
      currency: 'INR',
      line_items: [{ name: '<b>Item</b>', quantity: 1, unit_price: 100, line_total: 100 }],
      subtotal: 100,
      tax_rate: 18,
      tax_amount: 18,
      discount_amount: 0,
      total_amount: 118,
    });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('INV-2026-0001');
  });
});
