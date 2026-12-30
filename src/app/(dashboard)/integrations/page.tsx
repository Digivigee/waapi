"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  Camera,
  Copy,
  CreditCard,
  FileSpreadsheet,
  Loader2,
  Megaphone,
  MessageCircle,
  Plug,
  Settings2,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { getSiteUrl } from "@/lib/site-url";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ProviderId =
  | "razorpay"
  | "google_reviews"
  | "google_sheets"
  | "meta_lead_ads"
  | "google_calendar"
  | "instagram"
  | "messenger";

interface ProviderSpec {
  id: ProviderId;
  title: string;
  desc: string;
  icon: typeof Plug;
  webhookPath?: (origin: string) => string;
  configFields: Array<{ key: string; label: string; placeholder: string }>;
  credentialFields: Array<{ key: string; label: string; placeholder: string }>;
}

const PROVIDERS: ProviderSpec[] = [
  {
    id: "razorpay",
    title: "Razorpay / UPI Payment Links",
    desc: "Generate UPI / Card payment links right from orders, invoices, or chat and auto-mark paid via webhook.",
    icon: CreditCard,
    webhookPath: (origin) => `${origin}/api/integrations/razorpay/webhook`,
    configFields: [],
    credentialFields: [
      { key: "key_id", label: "Razorpay Key ID", placeholder: "rzp_live_..." },
      { key: "key_secret", label: "Razorpay Key Secret", placeholder: "••••••••" },
      { key: "webhook_secret", label: "Webhook Secret", placeholder: "••••••••" },
    ],
  },
  {
    id: "google_reviews",
    title: "Google Reviews Automation",
    desc: "Send one-click Google Review links after order delivery or conversation resolution.",
    icon: Star,
    configFields: [
      { key: "business_name", label: "Business Name", placeholder: "Digivigee API Store" },
      { key: "review_url", label: "Google Review Link", placeholder: "https://g.page/r/..." },
    ],
    credentialFields: [],
  },
  {
    id: "google_sheets",
    title: "Google Sheets Lead Sync",
    desc: "Push new rows from Apps Script / Make / Zapier into contacts and optionally trigger a drip campaign.",
    icon: FileSpreadsheet,
    webhookPath: (origin) => `${origin}/api/integrations/leads/webhook/google_sheets`,
    configFields: [
      { key: "sheet_id", label: "Sheet ID (reference)", placeholder: "1BxiMVs0..." },
      { key: "default_drip_campaign_id", label: "Auto-Enroll Drip Campaign ID (optional)", placeholder: "UUID" },
    ],
    credentialFields: [
      { key: "webhook_token", label: "Webhook Token (Bearer / ?token=)", placeholder: "long-random-token" },
    ],
  },
  {
    id: "meta_lead_ads",
    title: "Meta Lead Ads Sync",
    desc: "Ingest Facebook & Instagram Instant Form leads directly into Contacts with audit logging.",
    icon: Megaphone,
    webhookPath: (origin) => `${origin}/api/integrations/leads/webhook/meta_lead_ads`,
    configFields: [
      { key: "default_drip_campaign_id", label: "Auto-Enroll Drip Campaign ID (optional)", placeholder: "UUID" },
    ],
    credentialFields: [
      { key: "webhook_token", label: "Webhook Token (Bearer / ?token=)", placeholder: "long-random-token" },
    ],
  },
  {
    id: "google_calendar",
    title: "Google Calendar Sync",
    desc: "Mirror CRM appointments to Google Calendar using REST API with an encrypted OAuth access token.",
    icon: Calendar,
    configFields: [
      { key: "calendar_id", label: "Calendar ID", placeholder: "primary" },
    ],
    credentialFields: [
      { key: "access_token", label: "OAuth Access Token", placeholder: "ya29.a0..." },
    ],
  },
  {
    id: "instagram",
    title: "Instagram DM Channel",
    desc: "Receive and reply to Instagram Direct Messages inside your unified team inbox.",
    icon: Camera,
    webhookPath: (origin) => `${origin}/api/integrations/meta-omnichannel/webhook`,
    configFields: [
      { key: "page_id", label: "Instagram Business / Page ID", placeholder: "178414..." },
    ],
    credentialFields: [
      { key: "page_access_token", label: "Page Access Token", placeholder: "EAA..." },
    ],
  },
  {
    id: "messenger",
    title: "Facebook Messenger Channel",
    desc: "Receive and reply to Facebook Page Messenger conversations inside your unified inbox.",
    icon: MessageCircle,
    webhookPath: (origin) => `${origin}/api/integrations/meta-omnichannel/webhook`,
    configFields: [
      { key: "page_id", label: "Facebook Page ID", placeholder: "100234..." },
    ],
    credentialFields: [
      { key: "page_access_token", label: "Page Access Token", placeholder: "EAA..." },
    ],
  },
];

interface IntegrationRecord {
  provider: ProviderId;
  isEnabled: boolean;
  hasCredentials: boolean;
  config: Record<string, unknown>;
}

export default function IntegrationsPage() {
  const [records, setRecords] = useState<Map<ProviderId, IntegrationRecord>>(new Map());
  const [loading, setLoading] = useState(true);
  const [origin, setOrigin] = useState("");

  const [editing, setEditing] = useState<ProviderSpec | null>(null);
  const [configDraft, setConfigDraft] = useState<Record<string, string>>({});
  const [credsDraft, setCredsDraft] = useState<Record<string, string>>({});
  const [enabledDraft, setEnabledDraft] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setOrigin(getSiteUrl());
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/all", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { integrations?: IntegrationRecord[] };
      const map = new Map<ProviderId, IntegrationRecord>();
      for (const item of data.integrations ?? []) {
        map.set(item.provider, item);
      }
      setRecords(map);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function openConfig(spec: ProviderSpec) {
    const rec = records.get(spec.id);
    const nextCfg: Record<string, string> = {};
    for (const f of spec.configFields) {
      nextCfg[f.key] = typeof rec?.config?.[f.key] === "string" ? (rec.config[f.key] as string) : "";
    }
    setConfigDraft(nextCfg);
    setCredsDraft({});
    setEnabledDraft(rec ? rec.isEnabled : true);
    setEditing(spec);
  }

  async function handleSave() {
    if (!editing) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/integrations/${editing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isEnabled: enabledDraft,
          config: configDraft,
          credentials: credsDraft,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to save integration");
        return;
      }
      toast.success(`${editing.title} saved`);
      setEditing(null);
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function toggleEnabled(spec: ProviderSpec) {
    const rec = records.get(spec.id);
    const res = await fetch(`/api/integrations/${spec.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isEnabled: !(rec?.isEnabled ?? false) }),
    });
    if (!res.ok) {
      toast.error("Admin role required to toggle integrations");
      return;
    }
    toast.success(`${spec.title} ${!(rec?.isEnabled ?? false) ? "enabled" : "disabled"}`);
    await loadAll();
  }

  async function copyUrl(url: string) {
    await navigator.clipboard.writeText(url);
    toast.success("Webhook URL copied");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Plug className="h-6 w-6 text-primary" />
          Integrations (Optional)
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          All integrations are opt-in and encrypted with AES-256-GCM. Unconfigured integrations never block core CRM features.
        </p>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PROVIDERS.map((spec) => {
            const Icon = spec.icon;
            const rec = records.get(spec.id);
            const connected = Boolean(
              rec?.isEnabled && (spec.credentialFields.length === 0 || rec.hasCredentials),
            );
            const webhookUrl = spec.webhookPath && origin ? spec.webhookPath(origin) : null;

            return (
              <div key={spec.id} className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 space-y-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        connected
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                          : "border-border bg-muted text-muted-foreground"
                      }
                    >
                      {connected ? "Connected" : "Not Configured"}
                    </Badge>
                  </div>
                  <h2 className="font-semibold text-foreground">{spec.title}</h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">{spec.desc}</p>
                </div>

                <div className="space-y-2 border-t border-border pt-3">
                  {webhookUrl && (
                    <button
                      type="button"
                      onClick={() => void copyUrl(webhookUrl)}
                      className="flex w-full items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1 text-[10px] font-mono text-muted-foreground hover:text-foreground"
                    >
                      <span className="truncate flex-1 text-left">{webhookUrl}</span>
                      <Copy className="h-3 w-3 shrink-0" />
                    </button>
                  )}
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" className="flex-1" onClick={() => openConfig(spec)}>
                      <Settings2 className="h-3.5 w-3.5" />
                      Configure
                    </Button>
                    {rec && (
                      <Button size="sm" variant="ghost" onClick={() => void toggleEnabled(spec)}>
                        {rec.isEnabled ? "Disable" : "Enable"}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Config Dialog */}
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing?.title}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={enabledDraft}
                  onChange={(e) => setEnabledDraft(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Enable this integration
              </label>

              {editing.configFields.map((f) => (
                <div key={f.key} className="grid gap-1">
                  <Label className="text-xs">{f.label}</Label>
                  <Input
                    value={configDraft[f.key] ?? ""}
                    onChange={(e) => setConfigDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    placeholder={f.placeholder}
                  />
                </div>
              ))}

              {editing.credentialFields.map((f) => (
                <div key={f.key} className="grid gap-1">
                  <Label className="text-xs">{f.label} (Encrypted)</Label>
                  <Input
                    type="password"
                    value={credsDraft[f.key] ?? ""}
                    onChange={(e) => setCredsDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    placeholder={records.get(editing.id)?.hasCredentials ? "Leave blank to keep saved value" : f.placeholder}
                  />
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
