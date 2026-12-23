"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Loader2,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { formatDripDelay } from "@/lib/campaigns/powerups";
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

interface WhatsAppNumberOption {
  id: string;
  label: string;
  display_phone_number: string | null;
  is_default: boolean;
}

interface TemplateOption {
  id: string;
  name: string;
  language: string | null;
  whatsapp_config_id: string | null;
}

interface TagOption {
  id: string;
  name: string;
}

interface ContactOption {
  id: string;
  name: string | null;
  phone: string | null;
}

interface DripStep {
  id?: string;
  step_order?: number;
  delay_minutes: number;
  message_type: "template" | "text";
  template_name: string;
  template_language: string;
  body: string;
}

interface DripCampaignStats {
  total: number;
  active: number;
  completed: number;
  stopped_reply: number;
  cancelled: number;
  failed: number;
}

interface DripCampaign {
  id: string;
  name: string;
  description: string | null;
  whatsapp_config_id: string | null;
  status: "draft" | "active" | "paused";
  stop_on_reply: boolean;
  steps: DripStep[];
  stats: DripCampaignStats;
  created_at: string;
}

interface EnrollmentRow {
  id: string;
  status: string;
  current_step_order: number;
  next_send_at: string | null;
  last_error: string | null;
  enrolled_at: string;
  contact?: { id: string; name: string | null; phone: string | null } | null;
}

const DELAY_PRESETS = [
  { label: "Immediate", minutes: 0 },
  { label: "2 hours", minutes: 120 },
  { label: "Day 1", minutes: 1440 },
  { label: "Day 3", minutes: 4320 },
  { label: "Day 7", minutes: 10080 },
];

function statusClass(status: string): string {
  if (status === "active") return "border-emerald-500/40 bg-emerald-500/10 text-emerald-400";
  if (status === "paused") return "border-amber-500/40 bg-amber-500/10 text-amber-400";
  if (status === "stopped_reply") return "border-blue-500/40 bg-blue-500/10 text-blue-400";
  if (status === "completed") return "border-primary/40 bg-primary/10 text-primary";
  if (status === "failed") return "border-red-500/40 bg-red-500/10 text-red-400";
  return "border-border bg-muted text-muted-foreground";
}

function makeBlankStep(delayMinutes = 0): DripStep {
  return {
    delay_minutes: delayMinutes,
    message_type: "template",
    template_name: "",
    template_language: "en_US",
    body: "",
  };
}

export default function DripsPage() {
  const [campaigns, setCampaigns] = useState<DripCampaign[]>([]);
  const [numbers, setNumbers] = useState<WhatsAppNumberOption[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [tags, setTags] = useState<TagOption[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Builder dialog
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [whatsappConfigId, setWhatsappConfigId] = useState("");
  const [stopOnReply, setStopOnReply] = useState(true);
  const [steps, setSteps] = useState<DripStep[]>([makeBlankStep(0), makeBlankStep(1440)]);
  const [saving, setSaving] = useState(false);

  // Enroll dialog
  const [enrollCampaign, setEnrollCampaign] = useState<DripCampaign | null>(null);
  const [enrollTagId, setEnrollTagId] = useState("");
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [enrolling, setEnrolling] = useState(false);

  // Enrollments viewer dialog
  const [viewCampaign, setViewCampaign] = useState<DripCampaign | null>(null);
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([]);
  const [loadingEnrollments, setLoadingEnrollments] = useState(false);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/drips", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load drip campaigns");
      const data = (await res.json()) as { campaigns?: DripCampaign[] };
      setCampaigns(data.campaigns ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load drip campaigns");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMetaOptions = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/config?limit=100", { cache: "no-store" });
      if (res.ok) {
        const d = (await res.json()) as { configs?: WhatsAppNumberOption[] };
        setNumbers(d.configs ?? []);
      }
    } catch {
      // ignore
    }

    const supabase = createClient();
    const [{ data: tpls }, { data: tagRows }, { data: contactRows }] = await Promise.all([
      supabase
        .from("message_templates")
        .select("id, name, language, whatsapp_config_id")
        .eq("status", "APPROVED")
        .order("name", { ascending: true }),
      supabase.from("tags").select("id, name").order("name", { ascending: true }),
      supabase.from("contacts").select("id, name, phone").order("created_at", { ascending: false }).limit(200),
    ]);
    if (Array.isArray(tpls)) setTemplates(tpls as TemplateOption[]);
    if (Array.isArray(tagRows)) setTags(tagRows as TagOption[]);
    if (Array.isArray(contactRows)) setContacts(contactRows as ContactOption[]);
  }, []);

  useEffect(() => {
    void loadCampaigns();
    void loadMetaOptions();
  }, [loadCampaigns, loadMetaOptions]);

  function openCreate() {
    setEditingId(null);
    setName("");
    setDescription("");
    const def = numbers.find((n) => n.is_default) ?? numbers[0];
    setWhatsappConfigId(def?.id ?? "");
    setStopOnReply(true);
    setSteps([makeBlankStep(0), makeBlankStep(1440)]);
    setBuilderOpen(true);
  }

  function openEdit(c: DripCampaign) {
    setEditingId(c.id);
    setName(c.name);
    setDescription(c.description ?? "");
    setWhatsappConfigId(c.whatsapp_config_id ?? "");
    setStopOnReply(c.stop_on_reply);
    setSteps(
      c.steps.length > 0
        ? c.steps.map((s) => ({
            delay_minutes: Number(s.delay_minutes) || 0,
            message_type: s.message_type === "text" ? "text" : "template",
            template_name: s.template_name ?? "",
            template_language: s.template_language ?? "en_US",
            body: s.body ?? "",
          }))
        : [makeBlankStep(0)],
    );
    setBuilderOpen(true);
  }

  async function handleSave() {
    if (!name.trim()) {
      toast.error("Campaign name is required");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        whatsapp_config_id: whatsappConfigId || null,
        stop_on_reply: stopOnReply,
        steps: steps.map((s, idx) => ({
          step_order: idx + 1,
          delay_minutes: Math.max(0, Math.floor(Number(s.delay_minutes) || 0)),
          message_type: s.message_type,
          template_name: s.message_type === "template" ? s.template_name || null : null,
          template_language: s.template_language || "en_US",
          body: s.message_type === "text" ? s.body || null : null,
        })),
      };

      const res = await fetch(editingId ? `/api/drips/${editingId}` : "/api/drips", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to save campaign");
        return;
      }
      toast.success(editingId ? "Campaign updated" : "Campaign created");
      setBuilderOpen(false);
      await loadCampaigns();
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(c: DripCampaign) {
    const nextStatus = c.status === "active" ? "paused" : "active";
    const res = await fetch(`/api/drips/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(`Campaign ${nextStatus}`);
    await loadCampaigns();
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this drip campaign and all its enrollments?")) return;
    const res = await fetch(`/api/drips/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete campaign");
      return;
    }
    toast.success("Campaign deleted");
    await loadCampaigns();
  }

  async function handleEnroll() {
    if (!enrollCampaign) return;
    if (!enrollTagId && selectedContactIds.length === 0) {
      toast.error("Pick a tag or at least one contact");
      return;
    }
    setEnrolling(true);
    try {
      const res = await fetch(`/api/drips/${enrollCampaign.id}/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tag_id: enrollTagId || null,
          contact_ids: selectedContactIds,
          whatsapp_config_id: enrollCampaign.whatsapp_config_id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to enroll contacts");
        return;
      }
      toast.success(`Enrolled ${data.enrolled ?? 0} contact(s) (${data.skipped ?? 0} skipped)`);
      setEnrollCampaign(null);
      setEnrollTagId("");
      setSelectedContactIds([]);
      await loadCampaigns();
    } finally {
      setEnrolling(false);
    }
  }

  async function openEnrollments(c: DripCampaign) {
    setViewCampaign(c);
    setEnrollments([]);
    setLoadingEnrollments(true);
    try {
      const res = await fetch(`/api/drips/${c.id}/enrollments`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setEnrollments((data.enrollments ?? []) as EnrollmentRow[]);
    } finally {
      setLoadingEnrollments(false);
    }
  }

  async function cancelEnrollment(enrollmentId: string) {
    if (!viewCampaign) return;
    const res = await fetch(`/api/drips/${viewCampaign.id}/enrollments/${enrollmentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    });
    if (!res.ok) {
      toast.error("Failed to cancel enrollment");
      return;
    }
    toast.success("Enrollment cancelled");
    await openEnrollments(viewCampaign);
    await loadCampaigns();
  }

  function updateStep(index: number, patch: Partial<DripStep>) {
    setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  const filteredTemplates = whatsappConfigId
    ? templates.filter((t) => !t.whatsapp_config_id || t.whatsapp_config_id === whatsappConfigId)
    : templates;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Repeat className="h-6 w-6 text-primary" />
            Drip Campaigns
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Multi-step follow-up sequences across Day 0, Day 1, Day 3+ with automatic stop-on-reply.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New Drip Campaign
        </Button>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : campaigns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center">
          <Repeat className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">No drip campaigns yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Create your first multi-step WhatsApp follow-up sequence to nurture leads automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {campaigns.map((c) => {
            const num = numbers.find((n) => n.id === c.whatsapp_config_id);
            return (
              <div key={c.id} className="rounded-xl border border-border bg-card p-4 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate font-semibold text-foreground">{c.name}</h2>
                      <Badge variant="outline" className={statusClass(c.status)}>
                        {c.status}
                      </Badge>
                    </div>
                    {c.description && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{c.description}</p>
                    )}
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {c.steps.length} step(s) · {c.stop_on_reply ? "Stops on reply" : "Continues on reply"}
                      {num ? ` · From ${num.label}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => void toggleStatus(c)}
                      title={c.status === "active" ? "Pause" : "Activate"}
                    >
                      {c.status === "active" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </Button>
                    <Button size="icon" variant="outline" onClick={() => void handleDelete(c.id)}>
                      <Trash2 className="h-3.5 w-3.5 text-red-400" />
                    </Button>
                  </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-4 gap-2 rounded-lg bg-muted/40 p-2.5 text-center text-xs">
                  <div>
                    <p className="font-semibold text-foreground">{c.stats.total}</p>
                    <p className="text-[10px] text-muted-foreground">Enrolled</p>
                  </div>
                  <div>
                    <p className="font-semibold text-emerald-400">{c.stats.active}</p>
                    <p className="text-[10px] text-muted-foreground">Active</p>
                  </div>
                  <div>
                    <p className="font-semibold text-primary">{c.stats.completed}</p>
                    <p className="text-[10px] text-muted-foreground">Completed</p>
                  </div>
                  <div>
                    <p className="font-semibold text-blue-400">{c.stats.stopped_reply}</p>
                    <p className="text-[10px] text-muted-foreground">Replied</p>
                  </div>
                </div>

                {/* Timeline preview */}
                {c.steps.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {c.steps.map((s, idx) => (
                      <span
                        key={s.id ?? idx}
                        className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground"
                      >
                        <strong className="text-foreground">#{idx + 1}</strong> {formatDripDelay(Number(s.delay_minutes) || 0)} ·{" "}
                        {s.message_type === "template" ? s.template_name || "Template" : "Text"}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <Button size="sm" variant="outline" onClick={() => openEdit(c)}>
                    Edit Steps
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEnrollCampaign(c)}>
                    <UserPlus className="h-3.5 w-3.5" />
                    Enroll Contacts
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void openEnrollments(c)}>
                    <Users className="h-3.5 w-3.5" />
                    Enrollments
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Campaign Builder Dialog */}
      <Dialog open={builderOpen} onOpenChange={setBuilderOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Drip Campaign" : "New Drip Campaign"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Campaign Name *</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New Lead Nurture" />
              </div>
              <div className="grid gap-1.5">
                <Label>Send From (WhatsApp Number)</Label>
                <select
                  value={whatsappConfigId}
                  onChange={(e) => setWhatsappConfigId(e.target.value)}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
                >
                  <option value="">Account Default Number</option>
                  {numbers.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label} {n.display_phone_number ? `(${n.display_phone_number})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label>Description</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional note about this sequence"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={stopOnReply}
                onChange={(e) => setStopOnReply(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              Stop sequence automatically when the contact replies
            </label>

            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold">Sequence Steps ({steps.length})</Label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSteps((prev) => [...prev, makeBlankStep(1440)])}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Step
                </Button>
              </div>

              {steps.map((step, idx) => (
                <div key={idx} className="rounded-lg border border-border bg-muted/30 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Step {idx + 1} · {formatDripDelay(step.delay_minutes)}
                    </span>
                    {steps.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-xs text-red-400 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {DELAY_PRESETS.map((p) => (
                      <button
                        key={p.minutes}
                        type="button"
                        onClick={() => updateStep(idx, { delay_minutes: p.minutes })}
                        className={`rounded-md border px-2 py-0.5 text-[11px] ${
                          step.delay_minutes === p.minutes
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="grid gap-1">
                      <Label className="text-xs">Custom Delay (minutes)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={step.delay_minutes}
                        onChange={(e) =>
                          updateStep(idx, { delay_minutes: Math.max(0, Number(e.target.value) || 0) })
                        }
                      />
                    </div>
                    <div className="grid gap-1">
                      <Label className="text-xs">Message Type</Label>
                      <select
                        value={step.message_type}
                        onChange={(e) =>
                          updateStep(idx, {
                            message_type: e.target.value === "text" ? "text" : "template",
                          })
                        }
                        className="h-9 rounded-md border border-border bg-background px-2 text-xs"
                      >
                        <option value="template">Approved Template</option>
                        <option value="text">Free-form Text (24h window)</option>
                      </select>
                    </div>
                  </div>

                  {step.message_type === "template" ? (
                    <div className="grid gap-1">
                      <Label className="text-xs">Template</Label>
                      <select
                        value={step.template_name}
                        onChange={(e) => {
                          const tpl = filteredTemplates.find((t) => t.name === e.target.value);
                          updateStep(idx, {
                            template_name: e.target.value,
                            template_language: tpl?.language ?? "en_US",
                          });
                        }}
                        className="h-9 rounded-md border border-border bg-background px-2 text-xs"
                      >
                        <option value="">Select approved template...</option>
                        {filteredTemplates.map((t) => (
                          <option key={t.id} value={t.name}>
                            {t.name} ({t.language ?? "en_US"})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="grid gap-1">
                      <Label className="text-xs">Message Text</Label>
                      <textarea
                        rows={2}
                        value={step.body}
                        onChange={(e) => updateStep(idx, { body: e.target.value })}
                        placeholder="Hi! Just checking in..."
                        className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setBuilderOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Save Campaign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Enroll Contacts / Tag Dialog */}
      <Dialog open={Boolean(enrollCampaign)} onOpenChange={(o) => !o && setEnrollCampaign(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Enroll in &ldquo;{enrollCampaign?.name}&rdquo;</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-1.5">
              <Label>Enroll by Tag (optional)</Label>
              <select
                value={enrollTagId}
                onChange={(e) => setEnrollTagId(e.target.value)}
                className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
              >
                <option value="">— None —</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label>Or Select Contacts ({selectedContactIds.length} selected)</Label>
              <div className="max-h-48 overflow-y-auto rounded-md border border-border p-2 space-y-1">
                {contacts.map((c) => {
                  const checked = selectedContactIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedContactIds((prev) =>
                            e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                          )
                        }
                        className="accent-primary"
                      />
                      <span className="truncate font-medium text-foreground">
                        {c.name || c.phone || "Unnamed"}
                      </span>
                      <span className="ml-auto text-muted-foreground">{c.phone}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEnrollCampaign(null)}>Cancel</Button>
            <Button onClick={() => void handleEnroll()} disabled={enrolling}>
              {enrolling && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Enroll Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Enrollments Viewer Dialog */}
      <Dialog open={Boolean(viewCampaign)} onOpenChange={(o) => !o && setViewCampaign(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Enrollments — {viewCampaign?.name}</DialogTitle>
          </DialogHeader>
          {loadingEnrollments ? (
            <div className="flex h-36 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          ) : enrollments.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No contacts enrolled yet.
            </p>
          ) : (
            <div className="max-h-96 overflow-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 text-muted-foreground sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Contact</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Step</th>
                    <th className="px-3 py-2">Next Send</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {enrollments.map((en) => (
                    <tr key={en.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-foreground">{en.contact?.name || "Unknown"}</div>
                        <div className="text-muted-foreground">{en.contact?.phone || "—"}</div>
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant="outline" className={statusClass(en.status)}>
                          {en.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">#{en.current_step_order}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {en.next_send_at ? new Date(en.next_send_at).toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {en.status === "active" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void cancelEnrollment(en.id)}
                          >
                            <X className="h-3.5 w-3.5 text-red-400" />
                            Cancel
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
