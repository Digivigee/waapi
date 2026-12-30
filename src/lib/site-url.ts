export const DEFAULT_SITE_URL = "https://api.digivigee.com";

/**
 * Canonical public origin used for auth email links (forgot password,
 * signup confirmation, OAuth callback), invitations, webhooks, and
 * shareable widget URLs.
 *
 * Uses `NEXT_PUBLIC_SITE_URL` when explicitly set, otherwise defaults
 * to `https://api.digivigee.com` so emailed and copied links always
 * point to the official domain.
 */
export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const raw = configured && configured.length > 0 ? configured : DEFAULT_SITE_URL;
  return raw.replace(/\/+$/, "");
}

/**
 * Build an absolute URL on the canonical site origin.
 */
export function buildSiteUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getSiteUrl()}${normalizedPath}`;
}
