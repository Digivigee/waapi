import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeGstBreakdown,
  evaluateQuota,
  formatSubscriptionInvoiceNumber,
  isValidCustomDomain,
  isValidHexColor,
  resolveSupportedLocale,
} from './phase7';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('GST CGST/SGST vs IGST calculation', () => {
  it('splits 18% GST into 9% CGST + 9% SGST for intra-state supply', () => {
    const res = computeGstBreakdown({
      subtotal: 1000,
      gstRate: 18,
      sellerState: 'Gujarat',
      customerState: 'gujarat ',
    });
    expect(res.isIntraState).toBe(true);
    expect(res.cgstAmount).toBe(90);
    expect(res.sgstAmount).toBe(90);
    expect(res.igstAmount).toBe(0);
    expect(res.totalAmount).toBe(1180);
  });

  it('applies full IGST for inter-state supply or missing customer state', () => {
    const inter = computeGstBreakdown({
      subtotal: 1000,
      gstRate: 18,
      sellerState: 'Gujarat',
      customerState: 'Maharashtra',
    });
    expect(inter.isIntraState).toBe(false);
    expect(inter.cgstAmount).toBe(0);
    expect(inter.sgstAmount).toBe(0);
    expect(inter.igstAmount).toBe(180);
    expect(inter.totalAmount).toBe(1180);

    expect(formatSubscriptionInvoiceNumber(2026, 7)).toBe('RAAS-2026-0007');
  });
});

describe('usage quota enforcement (NULL = Unlimited)', () => {
  it('treats null, undefined, and non-positive caps as unlimited', () => {
    expect(evaluateQuota(9999, null)).toMatchObject({ unlimited: true, allowed: true, limit: null });
    expect(evaluateQuota(50, undefined)).toMatchObject({ unlimited: true, allowed: true, limit: null });
    expect(evaluateQuota(50, 0)).toMatchObject({ unlimited: true, allowed: true, limit: null });
    expect(evaluateQuota(50, -1)).toMatchObject({ unlimited: true, allowed: true, limit: null });
  });

  it('enforces explicit positive integer limits cleanly', () => {
    expect(evaluateQuota(3, 10)).toEqual({
      used: 3,
      limit: 10,
      unlimited: false,
      allowed: true,
      remaining: 7,
      percentUsed: 30,
    });
    expect(evaluateQuota(10, 10)).toEqual({
      used: 10,
      limit: 10,
      unlimited: false,
      allowed: false,
      remaining: 0,
      percentUsed: 100,
    });
    expect(evaluateQuota(15, 10).allowed).toBe(false);
  });
});

describe('white-label branding validation', () => {
  it('validates 6-digit hex colors and domain names', () => {
    expect(isValidHexColor(null)).toBe(true);
    expect(isValidHexColor('#10B981')).toBe(true);
    expect(isValidHexColor('#fff')).toBe(false);
    expect(isValidHexColor('red')).toBe(false);

    expect(isValidCustomDomain(null)).toBe(true);
    expect(isValidCustomDomain('crm.acme.in')).toBe(true);
    expect(isValidCustomDomain('https://crm.acme.in')).toBe(false);
    expect(isValidCustomDomain('bad domain/path')).toBe(false);
  });
});

describe('Hindi & Gujarati localization key parity', () => {
  it('resolves supported locales safely', () => {
    expect(resolveSupportedLocale('hi')).toBe('hi');
    expect(resolveSupportedLocale('gu')).toBe('gu');
    expect(resolveSupportedLocale('xx')).toBe('en');
  });

  it('keeps hi.json and gu.json at 100% key parity with en.json', () => {
    const dir = join(process.cwd(), 'messages');
    const enKeys = flattenKeys(JSON.parse(readFileSync(join(dir, 'en.json'), 'utf8')));
    const hiKeys = flattenKeys(JSON.parse(readFileSync(join(dir, 'hi.json'), 'utf8')));
    const guKeys = flattenKeys(JSON.parse(readFileSync(join(dir, 'gu.json'), 'utf8')));
    expect(hiKeys).toEqual(enKeys);
    expect(guKeys).toEqual(enKeys);
  });
});
