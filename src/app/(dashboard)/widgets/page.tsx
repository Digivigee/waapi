"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Code2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  QrCode,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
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

interface WidgetRow {
  id: string;
  slug: string;
  name: string;
  whatsapp_config_id: string | null;
  phone_number: string;
  prefilled_message: string;
  greeting_text: string;
  button_text: string;
  primary_color: string;
  position: "bottom-right" | "bottom-left";
  is_active: boolean;
  click_count: number;
  last_clicked_at: string | null;
  whatsapp_config?: {
    id: string;
    label: string;
    display_phone_number: string | null;
  } | null;
}

export default function WidgetsPage() {
  const [widgets, setWidgets] = useState<WidgetRow[]>([]);
  const [numbers, setNumbers] = useState<WhatsAppNumberOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [origin, setOrigin] = useState("");

  // Create / Edit modal
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [whatsappConfigId, setWhatsappConfigId] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [prefilledMessage, setPrefilledMessage] = useState("Hi! I would like to know more.");
  const [greetingText, setGreetingText] = useState("Chat with us on WhatsApp");
  const [buttonText, setButtonText] = useState("Chat on WhatsApp");
  const [primaryColor, setPrimaryColor] = useState("#25D366");
  const [position, setPosition] = useState<"bottom-right" | "bottom-left">("bottom-right");
  const [saving, setSaving] = useState(false);

  // QR modal
  const [qrWidget, setQrWidget] = useState<WidgetRow | null>(null);
  const [qrSvg, setQrSvg] = useState("");
  const [qrPngUrl, setQrPngUrl] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [wRes, nRes] = await Promise.all([
        fetch("/api/widgets", { cache: "no-store" }),
        fetch("/api/whatsapp/config?limit=100", { cache: "no-store" }),
      ]);
      if (wRes.ok) {
        const wData = (await wRes.json()) as { widgets?: WidgetRow[] };
        setWidgets(wData.widgets ?? []);
      }
      if (nRes.ok) {
        const nData = (await nRes.json()) as { configs?: WhatsAppNumberOption[] };
        setNumbers(nData.configs ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function openCreate() {
    setEditingId(null);
    setName("");
    const def = numbers.find((n) => n.is_default) ?? numbers[0];
    setWhatsappConfigId(def?.id ?? "");
    setPhoneNumber(def?.display_phone_number ?? "");
    setPrefilledMessage("Hi! I would like to know more.");
    setGreetingText("Chat with us on WhatsApp");
    setButtonText("Chat on WhatsApp");
    setPrimaryColor("#25D366");
    setPosition("bottom-right");
    setOpen(true);
  }

  function openEdit(w: WidgetRow) {
    setEditingId(w.id);
    setName(w.name);
    setWhatsappConfigId(w.whatsapp_config_id ?? "");
    setPhoneNumber(w.phone_number);
    setPrefilledMessage(w.prefilled_message ?? "");
    setGreetingText(w.greeting_text ?? "");
    setButtonText(w.button_text ?? "Chat on WhatsApp");
    setPrimaryColor(w.primary_color ?? "#25D366");
    setPosition(w.position === "bottom-left" ? "bottom-left" : "bottom-right");
    setOpen(true);
  }

  async function handleSave() {
    if (!name.trim() || !phoneNumber.trim()) {
      toast.error("Name and WhatsApp phone number are required");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        whatsapp_config_id: whatsappConfigId || null,
        phone_number: phoneNumber.trim(),
        prefilled_message: prefilledMessage.trim(),
        greeting_text: greetingText.trim(),
        button_text: buttonText.trim() || "Chat on WhatsApp",
        primary_color: primaryColor,
        position,
      };
      const res = await fetch(editingId ? `/api/widgets/${editingId}` : "/api/widgets", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to save widget");
        return;
      }
      toast.success(editingId ? "Widget updated" : "Widget created");
      setOpen(false);
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(w: WidgetRow) {
    const res = await fetch(`/api/widgets/${w.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !w.is_active }),
    });
    if (!res.ok) {
      toast.error("Failed to update widget");
      return;
    }
    toast.success(!w.is_active ? "Widget enabled" : "Widget paused");
    await loadAll();
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this widget and its short link?")) return;
    const res = await fetch(`/api/widgets/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete widget");
      return;
    }
    toast.success("Widget deleted");
    await loadAll();
  }

  async function openQrModal(w: WidgetRow) {
    setQrWidget(w);
    setQrSvg("");
    setQrPngUrl("");
    const shortUrl = `${origin || window.location.origin}/w/${w.slug}`;
    try {
      const [svg, png] = await Promise.all([
        QRCode.toString(shortUrl, {
          type: "svg",
          margin: 2,
          width: 300,
          color: { dark: "#111827", light: "#FFFFFF" },
        }),
        QRCode.toDataURL(shortUrl, {
          margin: 2,
          width: 600,
          color: { dark: "#111827", light: "#FFFFFF" },
        }),
      ]);
      setQrSvg(svg);
      setQrPngUrl(png);
    } catch {
      toast.error("Failed to generate local QR code");
    }
  }

  function downloadSvg() {
    if (!qrWidget || !qrSvg) return;
    const blob = new Blob([qrSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${qrWidget.slug}-qr.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function downloadPng() {
    if (!qrWidget || !qrPngUrl) return;
    const a = document.createElement("a");
    a.href = qrPngUrl;
    a.download = `${qrWidget.slug}-qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function copyText(text: string, label: string) {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <QrCode className="h-6 w-6 text-primary" />
            Website Chat Widget &amp; QR Builder
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create embeddable floating WhatsApp buttons, trackable short links, and downloadable local QR codes.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New Widget / QR
        </Button>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : widgets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center">
          <QrCode className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">No widgets or QR links yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Create your first WhatsApp widget to get an embed script, short link, and print-ready QR code.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {widgets.map((w) => {
            const shortUrl = `${origin}/w/${w.slug}`;
            const embedSnippet = `<script src="${origin}/api/widgets/embed/${w.slug}" async></script>`;
            return (
              <div key={w.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold text-foreground truncate">{w.name}</h2>
                      <Badge
                        variant="outline"
                        className={
                          w.is_active
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                            : "border-border bg-muted text-muted-foreground"
                        }
                      >
                        {w.is_active ? "Active" : "Paused"}
                      </Badge>
                      {w.whatsapp_config?.label && (
                        <Badge variant="outline" className="text-[10px]">
                          {w.whatsapp_config.label}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {w.phone_number} · <span className="font-mono">/w/{w.slug}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xl font-bold text-foreground">{w.click_count.toLocaleString()}</p>
                    <p className="text-[10px] text-muted-foreground">clicks</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/20 shrink-0"
                    style={{ backgroundColor: w.primary_color }}
                  />
                  <span className="truncate text-muted-foreground">{w.greeting_text}</span>
                  <span className="ml-auto text-[10px] uppercase text-muted-foreground">
                    {w.position}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <Button size="sm" variant="outline" onClick={() => void openQrModal(w)}>
                    <QrCode className="h-3.5 w-3.5" />
                    QR &amp; Preview
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void copyText(embedSnippet, "Embed script")}>
                    <Code2 className="h-3.5 w-3.5" />
                    Copy Script
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void copyText(shortUrl, "Short link")}>
                    <Link2 className="h-3.5 w-3.5" />
                    Copy Link
                  </Button>
                  <a
                    href={shortUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs hover:bg-muted"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <Button size="sm" variant="ghost" onClick={() => void toggleActive(w)}>
                    {w.is_active ? "Pause" : "Enable"}
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => openEdit(w)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => void handleDelete(w.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-red-400" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Widget Modal */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Widget / QR" : "Create Website Widget / QR"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Widget Name *</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Website Floating Chat" />
              </div>
              <div className="grid gap-1.5">
                <Label>Linked WhatsApp Number</Label>
                <select
                  value={whatsappConfigId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setWhatsappConfigId(id);
                    const picked = numbers.find((n) => n.id === id);
                    if (picked?.display_phone_number && !phoneNumber) {
                      setPhoneNumber(picked.display_phone_number);
                    }
                  }}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
                >
                  <option value="">— Optional —</option>
                  {numbers.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label} {n.display_phone_number ? `(${n.display_phone_number})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label>WhatsApp Phone Number (with country code) *</Label>
              <Input
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>

            <div className="grid gap-1.5">
              <Label>Prefilled Message</Label>
              <Input
                value={prefilledMessage}
                onChange={(e) => setPrefilledMessage(e.target.value)}
                placeholder="Hi! I would like to know more."
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Greeting Bubble</Label>
                <Input value={greetingText} onChange={(e) => setGreetingText(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Button Label</Label>
                <Input value={buttonText} onChange={(e) => setButtonText(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Brand Color</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-9 w-12 rounded border border-border bg-transparent p-0.5"
                  />
                  <Input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label>Position</Label>
                <select
                  value={position}
                  onChange={(e) =>
                    setPosition(e.target.value === "bottom-left" ? "bottom-left" : "bottom-right")
                  }
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
                >
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                </select>
              </div>
            </div>

            {/* Live Preview */}
            <div className="relative h-32 rounded-lg border border-border bg-muted/30 p-3 overflow-hidden">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Live Widget Preview</p>
              <div
                className={`absolute bottom-3 flex flex-col gap-1.5 ${
                  position === "bottom-left" ? "left-3 items-start" : "right-3 items-end"
                }`}
              >
                <div className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-gray-900 shadow">
                  {greetingText || "Chat with us on WhatsApp"}
                </div>
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-white shadow-md"
                  style={{ backgroundColor: primaryColor }}
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  {buttonText || "Chat on WhatsApp"}
                </span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Save Widget
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* QR Code & Embed Modal */}
      <Dialog open={Boolean(qrWidget)} onOpenChange={(o) => !o && setQrWidget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{qrWidget?.name} — QR Code &amp; Embed</DialogTitle>
          </DialogHeader>
          {qrWidget && (
            <div className="space-y-4">
              <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-white p-4">
                {qrPngUrl ? (
                  <img
                    src={qrPngUrl}
                    alt={`QR code for ${qrWidget.name}`}
                    className="h-52 w-52"
                  />
                ) : (
                  <div className="flex h-52 w-52 items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-gray-500" />
                  </div>
                )}
                <p className="mt-2 font-mono text-[11px] text-gray-600">
                  {origin}/w/{qrWidget.slug}
                </p>
              </div>

              <div className="flex justify-center gap-2">
                <Button size="sm" variant="outline" onClick={downloadSvg} disabled={!qrSvg}>
                  <Download className="h-3.5 w-3.5" />
                  Download SVG
                </Button>
                <Button size="sm" onClick={downloadPng} disabled={!qrPngUrl}>
                  <Download className="h-3.5 w-3.5" />
                  Download PNG
                </Button>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Website Embed Script</Label>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded-md border border-border bg-muted px-2.5 py-1.5 text-[11px]">
                    {`<script src="${origin}/api/widgets/embed/${qrWidget.slug}" async></script>`}
                  </code>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() =>
                      void copyText(
                        `<script src="${origin}/api/widgets/embed/${qrWidget.slug}" async></script>`,
                        "Embed script",
                      )
                    }
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
