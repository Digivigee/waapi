'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { MessageTemplate, WhatsAppConfigSummary } from '@/types';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Loader2, FileText, ArrowRight, Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';

const categoryColors: Record<string, string> = {
  Marketing: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  Utility: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  Authentication: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
};

interface Step1Props {
  selectedTemplate: MessageTemplate | null;
  onSelect: (template: MessageTemplate) => void;
  selectedConfigId?: string | null;
  onSelectConfigId?: (configId: string | null) => void;
  onNext: () => void;
  onBack: () => void;
}

export function Step1ChooseTemplate({
  selectedTemplate,
  onSelect,
  selectedConfigId = null,
  onSelectConfigId,
  onNext,
  onBack,
}: Step1Props) {
  const t = useTranslations('Broadcasts.wizard');
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [configs, setConfigs] = useState<WhatsAppConfigSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        const supabase = createClient();
        const [tplRes, cfgRes] = await Promise.all([
          supabase
            .from('message_templates')
            .select('*')
            .eq('status', 'APPROVED')
            .order('created_at', { ascending: false }),
          fetch('/api/whatsapp/config?limit=200', { cache: 'no-store' })
            .then((r) => r.json())
            .catch(() => null),
        ]);

        if (tplRes.error) throw tplRes.error;
        setTemplates((tplRes.data as MessageTemplate[]) ?? []);

        if (cfgRes && Array.isArray(cfgRes.configs)) {
          const active = (cfgRes.configs as WhatsAppConfigSummary[]).filter(
            (c) => c.is_active
          );
          setConfigs(active);
          if (!selectedConfigId && onSelectConfigId) {
            const def = active.find((c) => c.is_default) ?? active[0] ?? null;
            if (def) onSelectConfigId(def.id);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t('chooseTemplate.errorLoad'));
      } finally {
        setLoading(false);
      }
    }

    void fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visibleTemplates = useMemo(() => {
    if (!selectedConfigId) return templates;
    return templates.filter(
      (tpl) =>
        tpl.whatsapp_config_id === selectedConfigId ||
        tpl.whatsapp_config_id == null
    );
  }, [templates, selectedConfigId]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <p className="text-sm text-red-400">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{t('chooseTemplate.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('chooseTemplate.subtitle')}
        </p>
      </div>

      {configs.length > 0 && (
        <div className="rounded-xl border border-border bg-card/60 p-4 space-y-2">
          <Label
            htmlFor="broadcast-from-number"
            className="text-xs font-medium text-foreground flex items-center gap-1.5"
          >
            <Phone className="h-3.5 w-3.5 text-emerald-400" />
            Send From (WhatsApp Number)
          </Label>
          <select
            id="broadcast-from-number"
            value={selectedConfigId ?? ''}
            onChange={(e) => onSelectConfigId?.(e.target.value || null)}
            className="flex h-9 w-full rounded-md border border-border bg-background px-3 py-1 text-sm text-foreground shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
          >
            {configs.map((cfg) => (
              <option key={cfg.id} value={cfg.id}>
                {cfg.label}
                {cfg.display_phone_number ? ` (${cfg.display_phone_number})` : ''}
                {cfg.is_default ? ' · Default' : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {visibleTemplates.length === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-border bg-card/50">
          <FileText className="mb-2 h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t('chooseTemplate.noTemplates')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('chooseTemplate.createFirst')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleTemplates.map((template) => {
            const isSelected = selectedTemplate?.id === template.id;
            const catColor = categoryColors[template.category] ?? categoryColors.Utility;

            return (
              <button
                key={template.id}
                onClick={() => onSelect(template)}
                className={`flex flex-col gap-3 rounded-xl border p-4 text-left transition-all ${
                  isSelected
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                    : 'border-border bg-card/50 hover:border-border hover:bg-card'
                }`}
              >
                <div className="flex items-start justify-between">
                  <h3 className="text-sm font-medium text-foreground">{template.name}</h3>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${catColor}`}
                  >
                    {template.category}
                  </span>
                </div>
                <p className="line-clamp-3 text-xs text-muted-foreground">{template.body_text}</p>
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  <span>{template.language ?? 'en_US'}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border pt-4">
        <Button variant="outline" onClick={onBack} className="border-border text-muted-foreground">
          {t('back')}
        </Button>
        <Button
          onClick={onNext}
          disabled={!selectedTemplate}
          className="bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {t('next')}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
