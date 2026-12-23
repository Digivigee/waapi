'use client';

import { Languages } from 'lucide-react';
import { useLocale } from 'next-intl';
import { LOCALE_META, SUPPORTED_LOCALES, type AppLocale } from '@/lib/platform/phase7';
import { cn } from '@/lib/utils';

export function LanguageSwitcher() {
  const currentLocale = useLocale() as AppLocale;

  function selectLocale(locale: AppLocale) {
    if (locale === currentLocale) return;
    document.cookie = `locale=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
    window.location.reload();
  }

  return (
    <div className="space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Languages className="size-4 text-muted-foreground" />
        Language
      </h3>
      <p className="text-xs text-muted-foreground">
        Choose your interface language (English, हिन्दी, ગુજરાતી, Español, 한국어, Português).
      </p>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {SUPPORTED_LOCALES.map((loc) => {
          const meta = LOCALE_META[loc];
          const active = loc === currentLocale;
          return (
            <button
              key={loc}
              type="button"
              onClick={() => selectLocale(loc)}
              className={cn(
                'flex flex-col items-start rounded-lg border bg-card px-3.5 py-2.5 text-left transition-colors',
                active
                  ? 'border-primary/60 ring-2 ring-primary/30 bg-primary/5'
                  : 'border-border hover:bg-muted/40',
              )}
            >
              <span className="text-sm font-semibold text-foreground">{meta.nativeLabel}</span>
              <span className="text-[11px] text-muted-foreground">{meta.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
