// ============================================================
// Phase 7 pure helpers:
//   - Supported locales (en, hi, gu, es, ko, pt)
//   - White-label branding hex/domain validation
//   - Subscription GST (CGST+SGST vs IGST) calculation
//   - Usage quota evaluation (NULL / -1 / undefined = Unlimited)
// ============================================================

export const SUPPORTED_LOCALES = ['en', 'hi', 'gu', 'es', 'ko', 'pt'] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_META: Record<AppLocale, { label: string; nativeLabel: string }> = {
  en: { label: 'English', nativeLabel: 'English' },
  hi: { label: 'Hindi', nativeLabel: 'हिन्दी' },
  gu: { label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
  es: { label: 'Spanish', nativeLabel: 'Español' },
  ko: { label: 'Korean', nativeLabel: '한국어' },
  pt: { label: 'Portuguese', nativeLabel: 'Português' },
};

export function resolveSupportedLocale(raw: string | null | undefined): AppLocale {
  const candidate = (raw ?? '').trim().toLowerCase();
  if ((SUPPORTED_LOCALES as readonly string[]).includes(candidate)) {
    return candidate as AppLocale;
  }
  return 'en';
}

// ------------------------------------------------------------
// White-Label Branding Validation
// ------------------------------------------------------------

export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const CUSTOM_DOMAIN_RE =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

export function isValidHexColor(value: string | null | undefined): boolean {
  if (!value) return true; // optional field
  return HEX_COLOR_RE.test(value.trim());
}

export function isValidCustomDomain(value: string | null | undefined): boolean {
  if (!value) return true; // optional field
  const clean = value.trim().toLowerCase();
  if (clean.includes('://') || clean.includes('/') || clean.includes(' ')) return false;
  return CUSTOM_DOMAIN_RE.test(clean);
}

// ------------------------------------------------------------
// Subscription GST Calculation (SAC 998314)
// ------------------------------------------------------------

export interface GstBreakdown {
  subtotal: number;
  gstRate: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  isIntraState: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeState(s: string | null | undefined): string {
  return (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function computeGstBreakdown(params: {
  subtotal: number;
  gstRate?: number;
  sellerState?: string | null;
  customerState?: string | null;
}): GstBreakdown {
  const subtotal = round2(Math.max(0, Number(params.subtotal) || 0));
  const gstRate = Math.max(0, Math.min(100, Number(params.gstRate ?? 18)));
  const taxAmount = round2((subtotal * gstRate) / 100);

  const sState = normalizeState(params.sellerState);
  const cState = normalizeState(params.customerState);
  // Intra-state when both states match (and non-empty); otherwise IGST.
  const isIntraState = Boolean(sState && cState && sState === cState);

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (isIntraState) {
    cgstAmount = round2(taxAmount / 2);
    sgstAmount = round2(taxAmount - cgstAmount);
  } else {
    igstAmount = taxAmount;
  }

  return {
    subtotal,
    gstRate,
    taxAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalAmount: round2(subtotal + taxAmount),
    isIntraState,
  };
}

export function formatSubscriptionInvoiceNumber(year: number, seq: number): string {
  return `RAAS-${year}-${String(Math.max(1, Math.floor(seq))).padStart(4, '0')}`;
}

// ------------------------------------------------------------
// Usage Quota Evaluation
// ------------------------------------------------------------

export interface QuotaCheckResult {
  used: number;
  limit: number | null; // null = Unlimited
  unlimited: boolean;
  allowed: boolean;
  remaining: number | null;
  percentUsed: number;
}

export function evaluateQuota(used: number, rawLimit: number | null | undefined): QuotaCheckResult {
  const safeUsed = Math.max(0, Math.floor(Number(used) || 0));
  const isUnlimited =
    rawLimit === null ||
    rawLimit === undefined ||
    !Number.isFinite(rawLimit) ||
    rawLimit <= 0;

  if (isUnlimited) {
    return {
      used: safeUsed,
      limit: null,
      unlimited: true,
      allowed: true,
      remaining: null,
      percentUsed: 0,
    };
  }

  const limit = Math.floor(rawLimit);
  const remaining = Math.max(0, limit - safeUsed);
  return {
    used: safeUsed,
    limit,
    unlimited: false,
    allowed: safeUsed < limit,
    remaining,
    percentUsed: Math.min(100, Math.round((safeUsed / limit) * 100)),
  };
}
