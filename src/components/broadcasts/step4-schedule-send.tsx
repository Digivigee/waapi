'use client';

import { useEffect, useState } from 'react';
import { countAudience, type AudienceConfig } from '@/lib/broadcast-audience';
import { createClient } from '@/lib/supabase/client';
import { MessageTemplate } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { ArrowLeft, Send, Loader2, Users, Save, CalendarClock, FlaskConical } from 'lucide-react';
import { useTranslations } from 'next-intl';

interface Step4Props {
  name: string;
  onNameChange: (name: string) => void;
  template: MessageTemplate;
  audience: AudienceConfig;
  whatsappConfigId?: string | null;
  scheduledFor?: string;
  onScheduledForChange?: (value: string) => void;
  abTestEnabled?: boolean;
  onAbTestEnabledChange?: (value: boolean) => void;
  abSplitPercent?: number;
  onAbSplitPercentChange?: (value: number) => void;
  variantBTemplate?: MessageTemplate | null;
  onVariantBTemplateChange?: (tpl: MessageTemplate | null) => void;
  onSend: () => void;
  onSaveDraft?: () => void;
  onBack: () => void;
  isProcessing: boolean;
  progress: number;
}

export function Step4ScheduleSend({
  name,
  onNameChange,
  template,
  audience,
  whatsappConfigId,
  scheduledFor = '',
  onScheduledForChange,
  abTestEnabled = false,
  onAbTestEnabledChange,
  abSplitPercent = 50,
  onAbSplitPercentChange,
  variantBTemplate = null,
  onVariantBTemplateChange,
  onSend,
  onSaveDraft,
  onBack,
  isProcessing,
  progress,
}: Step4Props) {
  const t = useTranslations('Broadcasts.wizard');
  const [showConfirm, setShowConfirm] = useState(false);
  const [estimatedReach, setEstimatedReach] = useState<number>(0);
  const [loadingReach, setLoadingReach] = useState(true);
  const [availableTemplates, setAvailableTemplates] = useState<MessageTemplate[]>([]);

  useEffect(() => {
    async function calculateReach() {
      setLoadingReach(true);
      try {
        setEstimatedReach((await countAudience(createClient(), audience)) ?? 0);
      } catch {
        setEstimatedReach(0);
      } finally {
        setLoadingReach(false);
      }
    }

    calculateReach();
  }, [audience]);

  useEffect(() => {
    if (!abTestEnabled) return;
    const supabase = createClient();
    let query = supabase
      .from('message_templates')
      .select('*')
      .eq('status', 'APPROVED')
      .order('name', { ascending: true });
    if (whatsappConfigId) {
      query = query.eq('whatsapp_config_id', whatsappConfigId);
    }
    query.then(({ data }) => {
      if (Array.isArray(data)) {
        setAvailableTemplates(data as MessageTemplate[]);
      }
    });
  }, [abTestEnabled, whatsappConfigId]);

  const audienceLabel =
    audience.type === 'all'
      ? t('scheduleSend.audienceAll')
      : audience.type === 'tags'
        ? t('scheduleSend.audienceTags')
        : audience.type === 'csv'
          ? t('scheduleSend.audienceCsv')
          : t('scheduleSend.audienceField');

  const isScheduled = Boolean(scheduledFor && new Date(scheduledFor).getTime() > Date.now());
  const abMissingVariantB = abTestEnabled && !variantBTemplate;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{t('scheduleSend.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('scheduleSend.subtitle')}
        </p>
      </div>

      {/* Broadcast Name */}
      <div>
        <label className="mb-1.5 block text-sm font-medium text-foreground">{t('scheduleSend.broadcastName')}</label>
        <Input
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={t('scheduleSend.broadcastNamePlaceholder')}
          className="border-border bg-muted text-foreground placeholder:text-muted-foreground"
        />
      </div>

      {/* Schedule for later */}
      {onScheduledForChange && (
        <div className="rounded-xl border border-border bg-card/50 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm font-medium text-foreground">
              <CalendarClock className="h-4 w-4 text-primary" />
              Schedule for later (optional)
            </label>
            {scheduledFor && (
              <button
                type="button"
                onClick={() => onScheduledForChange('')}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Clear (send now)
              </button>
            )}
          </div>
          <Input
            type="datetime-local"
            value={scheduledFor}
            onChange={(e) => onScheduledForChange(e.target.value)}
            className="border-border bg-background text-foreground max-w-xs"
          />
          <p className="text-xs text-muted-foreground">
            Leave blank to send immediately, or pick a future date &amp; time (dispatched automatically by cron).
          </p>
        </div>
      )}

      {/* A/B Testing */}
      {onAbTestEnabledChange && (
        <div className="rounded-xl border border-border bg-card/50 p-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-primary" />
              <div>
                <p className="text-sm font-medium text-foreground">A/B Test Templates</p>
                <p className="text-xs text-muted-foreground">
                  Split recipients deterministically between Variant A ({template.name}) and Variant B.
                </p>
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={abTestEnabled}
                onChange={(e) => onAbTestEnabledChange(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              Enable
            </label>
          </div>

          {abTestEnabled && (
            <div className="space-y-3 border-t border-border pt-3">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">Traffic Split</span>
                  <span className="text-muted-foreground">
                    Variant A: <strong className="text-foreground">{abSplitPercent}%</strong> / Variant B:{' '}
                    <strong className="text-foreground">{100 - abSplitPercent}%</strong>
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={90}
                  step={5}
                  value={abSplitPercent}
                  onChange={(e) => onAbSplitPercentChange?.(Number(e.target.value))}
                  className="w-full accent-primary"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  Variant B Approved Template
                </label>
                <select
                  value={variantBTemplate?.id ?? ''}
                  onChange={(e) => {
                    const tpl = availableTemplates.find((item) => item.id === e.target.value) ?? null;
                    onVariantBTemplateChange?.(tpl);
                  }}
                  className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
                >
                  <option value="">Select Variant B template...</option>
                  {availableTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.language ?? 'en_US'})
                    </option>
                  ))}
                </select>
                {abMissingVariantB && (
                  <p className="mt-1 text-xs text-amber-400">
                    Choose a Variant B template or disable A/B testing to proceed.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Summary Card */}
      <div className="rounded-xl border border-border bg-card/50 p-4 space-y-3">
        <p className="text-sm font-medium text-foreground">{t('scheduleSend.summary')}</p>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">{t('scheduleSend.template')}</p>
            <p className="text-foreground">
              {abTestEnabled && variantBTemplate
                ? `${template.name} (${abSplitPercent}%) vs ${variantBTemplate.name} (${100 - abSplitPercent}%)`
                : template.name}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('scheduleSend.audience')}</p>
            <p className="text-foreground">{audienceLabel}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('scheduleSend.estimatedReach')}</p>
            <div className="flex items-center gap-1.5">
              {loadingReach ? (
                <Loader2 className="h-3 w-3 animate-spin text-primary" />
              ) : (
                <>
                  <Users className="h-3.5 w-3.5 text-primary" />
                  <p className="font-medium text-foreground">{estimatedReach.toLocaleString()}</p>
                </>
              )}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('scheduleSend.language')}</p>
            <p className="text-foreground">{template.language ?? 'en_US'}</p>
          </div>
        </div>
      </div>

      {/* Processing overlay */}
      {isProcessing && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <p className="text-sm font-medium text-foreground">{t('scheduleSend.sending')}</p>
            </div>
            <span className="text-xs font-medium text-primary">{progress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-muted">
            <div
              className="h-1.5 rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <Button
          variant="outline"
          onClick={onBack}
          disabled={isProcessing}
          className="border-border text-muted-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('back')}
        </Button>

        <div className="flex items-center gap-2">
          {onSaveDraft && (
            <Button
              variant="outline"
              onClick={onSaveDraft}
              disabled={!name.trim() || isProcessing}
              className="border-border text-muted-foreground hover:bg-muted disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {t('scheduleSend.saveDraft')}
            </Button>
          )}

          <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
            <DialogTrigger
              render={
                <Button
                  disabled={!name.trim() || isProcessing || abMissingVariantB}
                  className="bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                />
              }
            >
              {isScheduled ? <CalendarClock className="h-4 w-4" /> : <Send className="h-4 w-4" />}
              {isScheduled ? 'Schedule Broadcast' : t('scheduleSend.sendNow')}
            </DialogTrigger>
            <DialogContent className="border-border bg-popover sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-popover-foreground">
                  {isScheduled ? 'Schedule this broadcast?' : t('scheduleSend.confirmTitle')}
                </DialogTitle>
                <DialogDescription className="text-muted-foreground">
                  {isScheduled ? (
                    <>
                      This broadcast will be queued for{' '}
                      <span className="font-medium text-popover-foreground">
                        {new Date(scheduledFor).toLocaleString()}
                      </span>{' '}
                      and sent to{' '}
                      <span className="font-medium text-popover-foreground">
                        {estimatedReach.toLocaleString()}
                      </span>{' '}
                      recipients.
                    </>
                  ) : (
                    t.rich('scheduleSend.confirmDesc', {
                      count: estimatedReach,
                      template: template.name,
                      b: (chunks) => (
                        <span className="font-medium text-popover-foreground">{chunks}</span>
                      ),
                    })
                  )}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setShowConfirm(false)}
                  className="border-border text-muted-foreground"
                >
                  {t('cancel')}
                </Button>
                <Button
                  onClick={() => {
                    setShowConfirm(false);
                    onSend();
                  }}
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {isScheduled ? <CalendarClock className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                  {isScheduled ? 'Confirm Schedule' : t('scheduleSend.sendNow')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </div>
  );
}
