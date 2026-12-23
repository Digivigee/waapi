import { NextResponse } from 'next/server';
import {
  ForbiddenError,
  UnauthorizedError,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function money(val: unknown, currency: string): string {
  const n = Number(val ?? 0);
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `;
  return `${symbol}${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { supabase, accountId } = await requireRole('viewer');

    const { data: inv, error } = await supabase
      .from('subscription_invoices')
      .select('*')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!inv) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

    const currency = String(inv.currency ?? 'INR');
    const isIntra = Number(inv.cgst_amount ?? 0) > 0 || Number(inv.sgst_amount ?? 0) > 0;
    const halfRate = Math.round((Number(inv.gst_rate ?? 18) / 2) * 100) / 100;

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Tax Invoice ${esc(inv.invoice_number)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 32px; color: #0f172a; background: #f8fafc; }
    .sheet { max-width: 820px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 36px; box-shadow: 0 4px 20px rgba(15,23,42,.04); }
    .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 20px; margin-bottom: 24px; }
    .brand { font-size: 22px; font-weight: 800; color: #059669; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; background: #d1fae5; color: #065f46; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 28px; font-size: 13px; line-height: 1.5; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #64748b; font-weight: 700; margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px; }
    th { text-align: left; background: #f1f5f9; padding: 10px 12px; border-bottom: 1px solid #cbd5e1; font-size: 12px; }
    td { padding: 12px; border-bottom: 1px solid #e2e8f0; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .totals { margin-left: auto; width: 320px; font-size: 13px; }
    .totals tr td { padding: 6px 8px; border: none; }
    .totals tr.grand td { border-top: 2px solid #0f172a; font-size: 15px; font-weight: 800; padding-top: 10px; }
    .actions { text-align: right; max-width: 820px; margin: 0 auto 14px; }
    .print-btn { background: #059669; color: #fff; border: 0; border-radius: 8px; padding: 9px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .footer { margin-top: 32px; border-top: 1px solid #e2e8f0; padding-top: 14px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
    @media print {
      body { background: #fff; padding: 0; }
      .actions { display: none; }
      .sheet { border: none; box-shadow: none; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="actions">
    <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
  </div>
  <div class="sheet">
    <div class="head">
      <div>
        <div class="brand">${esc(inv.seller_legal_name || 'DIGIVIGEE')}</div>
        <div style="font-size:12px;color:#475569;margin-top:4px;">TAX INVOICE (Original for Recipient)</div>
      </div>
      <div style="text-align:right;font-size:13px;">
        <span class="badge">${esc(inv.status)}</span>
        <div style="margin-top:8px;"><strong>Invoice #:</strong> ${esc(inv.invoice_number)}</div>
        <div><strong>Date:</strong> ${esc(inv.issue_date)}</div>
        <div><strong>SAC Code:</strong> 998314</div>
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <div class="label">Seller Details</div>
        <div><strong>${esc(inv.seller_legal_name || 'DIGIVIGEE')}</strong></div>
        <div>State: ${esc(inv.seller_state || '—')}</div>
        <div>GSTIN: ${esc(inv.seller_gstin || 'Not provided')}</div>
      </div>
      <div class="box">
        <div class="label">Billed To</div>
        <div><strong>${esc(inv.customer_legal_name || 'Customer')}</strong></div>
        <div>State / Place of Supply: ${esc(inv.customer_state || '—')}</div>
        <div>GSTIN: ${esc(inv.customer_gstin || 'Unregistered')}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th>SAC</th>
          <th>Billing Cycle</th>
          <th class="num">Taxable Value</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>${esc(inv.plan_name)}</strong><br><span style="color:#64748b;font-size:12px;">Cloud SaaS Subscription — WhatsApp CRM Platform</span></td>
          <td>998314</td>
          <td style="text-transform:capitalize;">${esc(inv.billing_cycle || 'monthly')}</td>
          <td class="num">${esc(money(inv.subtotal, currency))}</td>
        </tr>
      </tbody>
    </table>

    <table class="totals">
      <tbody>
        <tr>
          <td>Taxable Subtotal</td>
          <td class="num">${esc(money(inv.subtotal, currency))}</td>
        </tr>
        ${
          isIntra
            ? `<tr>
                <td>CGST (${esc(halfRate)}%)</td>
                <td class="num">${esc(money(inv.cgst_amount, currency))}</td>
              </tr>
              <tr>
                <td>SGST (${esc(halfRate)}%)</td>
                <td class="num">${esc(money(inv.sgst_amount, currency))}</td>
              </tr>`
            : `<tr>
                <td>IGST (${esc(inv.gst_rate)}%)</td>
                <td class="num">${esc(money(inv.igst_amount, currency))}</td>
              </tr>`
        }
        <tr class="grand">
          <td>Total Amount</td>
          <td class="num">${esc(money(inv.total_amount, currency))}</td>
        </tr>
      </tbody>
    </table>

    <div class="footer">
      <div>Payment Ref: ${esc(inv.payment_reference || '—')}</div>
      <div>Computer-generated GST Tax Invoice · No signature required</div>
    </div>
  </div>
</body>
</html>`;

    return new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error);
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
