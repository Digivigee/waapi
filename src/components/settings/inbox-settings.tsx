"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Clock,
  Loader2,
  Star,
  Timer,
  Users,
  Save,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { parseReplyTarget } from "@/lib/settings/reply-target";
import {
  DEFAULT_BUSINESS_HOURS_SCHEDULE,
  DEFAULT_CSAT_PROMPT,
  DEFAULT_OOO_MESSAGE,
  WEEKDAYS,
  defaultInboxSettings,
  type BusinessHoursSchedule,
  type InboxSettings,
  type WeekdayKey,
} from "@/lib/inbox/productivity";
import type { WhatsAppConfigSummary } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SettingsPanelHead } from "./settings-panel-head";

const DAY_LABELS: Record<WeekdayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "Australia/Sydney",
];

type SectionTab = "routing" | "sla" | "hours" | "csat";

export function InboxSettings() {
  const { accountId, canEditSettings, profileLoading } = useAuth();
  const t = useTranslations("Settings.inbox");

  // Legacy reply target (kept for backwards compatibility)
  const [savedReplyTarget, setSavedReplyTarget] = useState<number | null>(null);
  const [replyTargetDraft, setReplyTargetDraft] = useState("");
  const [savingReplyTarget, setSavingReplyTarget] = useState(false);

  // Phase 2 productivity settings
  const [activeTab, setActiveTab] = useState<SectionTab>("routing");
  const [configs, setConfigs] = useState<WhatsAppConfigSummary[]>([]);
  const [selectedConfigId, setSelectedConfigId] = useState<string>(""); // "" = Account Default
  const [settings, setSettings] = useState<InboxSettings | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (!accountId) return;
    let cancelled = false;
    createClient()
      .from("accounts")
      .select("reply_target_minutes")
      .eq("id", accountId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) {
          toast.error(t("loadFailed"));
          return;
        }
        setSavedReplyTarget(data.reply_target_minutes);
        setReplyTargetDraft(String(data.reply_target_minutes));
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, t]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/whatsapp/config?limit=200", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data?.configs)) {
          setConfigs(data.configs as WhatsAppConfigSummary[]);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!accountId) return;
    let cancelled = false;
    setLoadingSettings(true);
    const qs = selectedConfigId ? `?configId=${encodeURIComponent(selectedConfigId)}` : "";
    fetch(`/api/settings/inbox${qs}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.settings) {
          setSettings(data.settings as InboxSettings);
        } else {
          setSettings(defaultInboxSettings(accountId, selectedConfigId || null));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSettings(defaultInboxSettings(accountId, selectedConfigId || null));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSettings(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, selectedConfigId]);

  const parsedTarget = parseReplyTarget(replyTargetDraft);
  const replyTargetDirty = parsedTarget !== null && parsedTarget !== savedReplyTarget;

  async function handleSaveReplyTarget() {
    if (!accountId || parsedTarget === null || !replyTargetDirty) return;
    setSavingReplyTarget(true);
    const { error } = await createClient()
      .from("accounts")
      .update({ reply_target_minutes: parsedTarget })
      .eq("id", accountId);
    setSavingReplyTarget(false);
    if (error) {
      toast.error(t("saveFailed"));
      return;
    }
    setSavedReplyTarget(parsedTarget);
    toast.success(t("saveSuccess"));
  }

  async function handleSaveSettings() {
    if (!settings || !canEditSettings) return;
    setSavingSettings(true);
    try {
      const res = await fetch("/api/settings/inbox", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...settings,
          whatsapp_config_id: selectedConfigId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to save inbox settings");
        return;
      }
      if (data?.settings) setSettings(data.settings as InboxSettings);
      toast.success("Inbox settings saved");
    } catch {
      toast.error("Failed to save inbox settings");
    } finally {
      setSavingSettings(false);
    }
  }

  function updateDay(day: WeekdayKey, patch: Partial<BusinessHoursSchedule[WeekdayKey]>) {
    setSettings((prev) => {
      if (!prev) return prev;
      const current = prev.business_hours_schedule?.[day] ?? DEFAULT_BUSINESS_HOURS_SCHEDULE[day];
      return {
        ...prev,
        business_hours_schedule: {
          ...DEFAULT_BUSINESS_HOURS_SCHEDULE,
          ...prev.business_hours_schedule,
          [day]: { ...current, ...patch },
        },
      };
    });
  }

  const controlsDisabled = !canEditSettings || profileLoading || loadingSettings || !settings;

  const tabs: { id: SectionTab; label: string; icon: typeof Users }[] = [
    { id: "routing", label: "Auto-Assignment", icon: Users },
    { id: "sla", label: "SLA Timers", icon: Timer },
    { id: "hours", label: "Business Hours & OOO", icon: Clock },
    { id: "csat", label: "CSAT Survey", icon: Star },
  ];

  return (
    <section className="max-w-3xl space-y-6 animate-in fade-in-50 duration-200">
      <SettingsPanelHead title={t("title")} description={t("description")} />

      {/* Scope selector (Account default vs per-number override) */}
      {configs.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <Label htmlFor="inbox-scope" className="text-xs font-medium text-muted-foreground">
            Settings scope
          </Label>
          <select
            id="inbox-scope"
            value={selectedConfigId}
            onChange={(e) => setSelectedConfigId(e.target.value)}
            className="h-8 rounded-md border border-border bg-muted px-2.5 text-xs text-foreground outline-none focus:border-primary/50"
          >
            <option value="">Account Default (all numbers)</option>
            {configs.map((cfg) => (
              <option key={cfg.id} value={cfg.id}>
                Override: {cfg.label}
                {cfg.display_phone_number ? ` (${cfg.display_phone_number})` : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {loadingSettings || !settings ? (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </CardContent>
        </Card>
      ) : (
        <Card>
          {activeTab === "routing" && (
            <>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-foreground">
                  <Users className="size-4 text-primary" />
                  Auto-Assignment (Round-Robin)
                </CardTitle>
                <CardDescription>
                  Automatically assign new unassigned inbound conversations across eligible team
                  members (owners, admins, and agents — viewers are skipped). Online members are
                  prioritized automatically via live presence.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Enable Round-Robin</p>
                    <p className="text-xs text-muted-foreground">
                      Rotate incoming unassigned chats fairly and notify the assigned agent.
                    </p>
                  </div>
                  <Switch
                    checked={settings.round_robin_enabled}
                    onCheckedChange={(checked) =>
                      setSettings((s) => (s ? { ...s, round_robin_enabled: checked } : s))
                    }
                    disabled={controlsDisabled}
                  />
                </div>
              </CardContent>
            </>
          )}

          {activeTab === "sla" && (
            <>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-foreground">
                  <Timer className="size-4 text-primary" />
                  SLA First-Response Timers
                </CardTitle>
                <CardDescription>
                  Track unanswered conversations with countdown badges, overdue filtering, and
                  automatic breach notifications.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Enable SLA Tracking</p>
                    <p className="text-xs text-muted-foreground">
                      Start timer on first inbound message (or when a closed chat reopens).
                    </p>
                  </div>
                  <Switch
                    checked={settings.sla_enabled}
                    onCheckedChange={(checked) =>
                      setSettings((s) => (s ? { ...s, sla_enabled: checked } : s))
                    }
                    disabled={controlsDisabled}
                  />
                </div>

                <div className="grid gap-2 sm:max-w-xs">
                  <Label htmlFor="sla-minutes">First-response SLA target (minutes)</Label>
                  <Input
                    id="sla-minutes"
                    type="number"
                    min={1}
                    max={10080}
                    value={settings.sla_first_response_minutes}
                    onChange={(e) =>
                      setSettings((s) =>
                        s
                          ? {
                              ...s,
                              sla_first_response_minutes: Math.max(
                                1,
                                Number.parseInt(e.target.value || "15", 10) || 15,
                              ),
                            }
                          : s,
                      )
                    }
                    disabled={controlsDisabled}
                  />
                  <p className="text-xs text-muted-foreground">
                    Chats turn amber within 5 minutes of breach and red when overdue.
                  </p>
                </div>

                <div className="border-t border-border pt-4">
                  <div className="grid gap-2 sm:max-w-xs">
                    <Label htmlFor="reply-target" className="text-muted-foreground">
                      {t("replyTarget")} — {t("minutesLabel")}
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        id="reply-target"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={1440}
                        step={1}
                        value={replyTargetDraft}
                        onChange={(e) => setReplyTargetDraft(e.target.value)}
                        disabled={!canEditSettings || profileLoading || savedReplyTarget === null}
                      />
                      {canEditSettings && (
                        <Button
                          variant="outline"
                          onClick={handleSaveReplyTarget}
                          disabled={savingReplyTarget || !replyTargetDirty}
                        >
                          {savingReplyTarget ? <Loader2 className="size-4 animate-spin" /> : t("save")}
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{t("hint")}</p>
                  </div>
                </div>
              </CardContent>
            </>
          )}

          {activeTab === "hours" && (
            <>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-foreground">
                  <Clock className="size-4 text-primary" />
                  Business Hours &amp; Out-of-Office Auto-Reply
                </CardTitle>
                <CardDescription>
                  Automatically send an out-of-office reply via the same WhatsApp number when
                  customers message outside your working hours.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Enable Business Hours &amp; OOO Reply
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Evaluated in your selected timezone on every inbound message.
                    </p>
                  </div>
                  <Switch
                    checked={settings.business_hours_enabled}
                    onCheckedChange={(checked) =>
                      setSettings((s) => (s ? { ...s, business_hours_enabled: checked } : s))
                    }
                    disabled={controlsDisabled}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="bh-timezone">Timezone</Label>
                    <select
                      id="bh-timezone"
                      value={settings.business_hours_timezone}
                      onChange={(e) =>
                        setSettings((s) =>
                          s ? { ...s, business_hours_timezone: e.target.value } : s,
                        )
                      }
                      disabled={controlsDisabled}
                      className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary/50"
                    >
                      {COMMON_TIMEZONES.includes(settings.business_hours_timezone) ? null : (
                        <option value={settings.business_hours_timezone}>
                          {settings.business_hours_timezone}
                        </option>
                      )}
                      {COMMON_TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid gap-2">
                    <Label htmlFor="ooo-cooldown">OOO cooldown (hours)</Label>
                    <Input
                      id="ooo-cooldown"
                      type="number"
                      min={1}
                      max={168}
                      value={settings.ooo_cooldown_hours}
                      onChange={(e) =>
                        setSettings((s) =>
                          s
                            ? {
                                ...s,
                                ooo_cooldown_hours: Math.max(
                                  1,
                                  Number.parseInt(e.target.value || "12", 10) || 12,
                                ),
                              }
                            : s,
                        )
                      }
                      disabled={controlsDisabled}
                    />
                  </div>
                </div>

                {/* Weekly schedule grid */}
                <div className="space-y-2 rounded-lg border border-border p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Weekly Schedule
                  </p>
                  <div className="divide-y divide-border/60">
                    {WEEKDAYS.map((day) => {
                      const entry =
                        settings.business_hours_schedule?.[day] ??
                        DEFAULT_BUSINESS_HOURS_SCHEDULE[day];
                      return (
                        <div
                          key={day}
                          className="flex flex-wrap items-center justify-between gap-3 py-2"
                        >
                          <div className="flex items-center gap-3">
                            <Switch
                              checked={entry.enabled}
                              onCheckedChange={(checked) => updateDay(day, { enabled: checked })}
                              disabled={controlsDisabled}
                            />
                            <span className="w-24 text-sm font-medium text-foreground">
                              {DAY_LABELS[day]}
                            </span>
                          </div>
                          {entry.enabled ? (
                            <div className="flex items-center gap-2">
                              <Input
                                type="time"
                                value={entry.start}
                                onChange={(e) => updateDay(day, { start: e.target.value })}
                                disabled={controlsDisabled}
                                className="h-8 w-32 text-xs"
                              />
                              <span className="text-xs text-muted-foreground">to</span>
                              <Input
                                type="time"
                                value={entry.end}
                                onChange={(e) => updateDay(day, { end: e.target.value })}
                                disabled={controlsDisabled}
                                className="h-8 w-32 text-xs"
                              />
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">Closed</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="ooo-message">Out-of-Office Message</Label>
                  <Textarea
                    id="ooo-message"
                    rows={3}
                    value={settings.ooo_message ?? DEFAULT_OOO_MESSAGE}
                    onChange={(e) =>
                      setSettings((s) => (s ? { ...s, ooo_message: e.target.value } : s))
                    }
                    disabled={controlsDisabled}
                    placeholder={DEFAULT_OOO_MESSAGE}
                  />
                </div>
              </CardContent>
            </>
          )}

          {activeTab === "csat" && (
            <>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-foreground">
                  <Star className="size-4 text-primary" />
                  CSAT Feedback Survey
                </CardTitle>
                <CardDescription>
                  Automatically ask customers for a 1–5 rating when a conversation is closed.
                  Replies (`1`–`5` or interactive list taps) are saved on the conversation.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Enable CSAT Survey</p>
                    <p className="text-xs text-muted-foreground">
                      Sent once per conversation when status changes to Closed / Resolved.
                    </p>
                  </div>
                  <Switch
                    checked={settings.csat_enabled}
                    onCheckedChange={(checked) =>
                      setSettings((s) => (s ? { ...s, csat_enabled: checked } : s))
                    }
                    disabled={controlsDisabled}
                  />
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="csat-prompt">Survey Prompt Text</Label>
                  <Textarea
                    id="csat-prompt"
                    rows={3}
                    value={settings.csat_prompt_text}
                    onChange={(e) =>
                      setSettings((s) => (s ? { ...s, csat_prompt_text: e.target.value } : s))
                    }
                    disabled={controlsDisabled}
                    placeholder={DEFAULT_CSAT_PROMPT}
                  />
                </div>
              </CardContent>
            </>
          )}

          {canEditSettings && (
            <div className="flex items-center justify-end border-t border-border px-6 py-4">
              <Button onClick={handleSaveSettings} disabled={savingSettings}>
                {savingSettings ? (
                  <>
                    <Loader2 className="mr-1.5 size-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="mr-1.5 size-4" />
                    Save Inbox Settings
                  </>
                )}
              </Button>
            </div>
          )}
        </Card>
      )}
    </section>
  );
}
