'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface TenantBranding {
  brandName: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  primaryColor: string | null;
  supportEmail: string | null;
  hidePoweredBy: boolean;
}

const DEFAULT_BRANDING: TenantBranding = {
  brandName: 'Digivigee API',
  logoLightUrl: null,
  logoDarkUrl: null,
  primaryColor: null,
  supportEmail: null,
  hidePoweredBy: false,
};

const BrandingContext = createContext<TenantBranding>(DEFAULT_BRANDING);

export function useBranding(): TenantBranding {
  return useContext(BrandingContext);
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<TenantBranding>(DEFAULT_BRANDING);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/settings/branding', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.branding) return;
        const b = d.branding;
        const primaryColor =
          typeof b.primary_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.primary_color)
            ? b.primary_color
            : null;
        if (primaryColor) {
          document.documentElement.style.setProperty('--brand-primary', primaryColor);
        }
        setBranding({
          brandName:
            typeof b.brand_name === 'string' && b.brand_name.trim()
              ? b.brand_name.trim()
              : 'Digivigee API',
          logoLightUrl: (b.logo_light_url as string | null) ?? null,
          logoDarkUrl: (b.logo_dark_url as string | null) ?? null,
          primaryColor,
          supportEmail: (b.support_email as string | null) ?? null,
          hidePoweredBy: Boolean(b.hide_powered_by),
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return <BrandingContext.Provider value={branding}>{children}</BrandingContext.Provider>;
}
