"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ClipboardList,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Table2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface WhatsAppNumberOption {
  id: string;
  label: string;
  display_phone_number: string | null;
  waba_id: string | null;
  is_default: boolean;
}

interface MetaFlowRow {
  id: string;
  meta_flow_id: string;
  name: string;
  status: string;
  categories: string[] | null;
  preview_url: string | null;
  last_synced_at: string | null;
  whatsapp_config_id: string | null;
  submission_count: number;
  whatsapp_config?: {
    id: string;
    label: string;
    display_phone_number: string | null;
    waba_id: string | null;
  } | null;
}

interface FlowSubmissionRow {
  id: string;
  meta_flow_id: string | null;
  response_json: Record<string, unknown>;
  submitted_at: string;
  contact?: { id: string; name: string | null; phone: string | null } | null;
}

function statusBadgeClass(status: string): string {
  const s = status.toUpperCase();
  if (s === "PUBLISHED") return "border-emerald-500/40 bg-emerald-500/10 text-emerald-400";
  if (s === "DEPRECATED" || s === "BLOCKED") return "border-red-500/40 bg-red-500/10 text-red-400";
  return "border-amber-500/40 bg-amber-500/10 text-amber-400";
}

function exportSubmissionsCsv(flowName: string, rows: FlowSubmissionRow[]) {
  const keys = Array.from(
    new Set(
      rows.flatMap((r) =>
        r.response_json && typeof r.response_json === "object"
          ? Object.keys(r.response_json).filter((k) => k !== "flow_token")
          : [],
      ),
    ),
  );
  const header = ["Submitted At", "Contact Name", "Phone", ...keys];
  const esc = (v: unknown) =>
    `"${String(v ?? "").replace(/"/g, '""')}"`;

  const lines = [
    header.map(esc).join(","),
    ...rows.map((r) =>
      [
        new Date(r.submitted_at).toISOString(),
        r.contact?.name ?? "",
        r.contact?.phone ?? "",
        ...keys.map((k) => {
          const val = r.response_json?.[k];
          return typeof val === "string" ? val : JSON.stringify(val ?? "");
        }),
      ]
        .map(esc)
        .join(","),
    ),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safe = flowName.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "meta-flow";
  a.download = `${safe}-submissions.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function MetaFlowsPage() {
  const [numbers, setNumbers] = useState<WhatsAppNumberOption[]>([]);
  const [selectedConfigId, setSelectedConfigId] = useState<string>("");
  const [flows, setFlows] = useState<MetaFlowRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [activeFlow, setActiveFlow] = useState<MetaFlowRow | null>(null);
  const [submissions, setSubmissions] = useState<FlowSubmissionRow[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);

  const loadNumbers = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/config?limit=100", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { configs?: WhatsAppNumberOption[] };
      const list = data.configs ?? [];
      setNumbers(list);
      setSelectedConfigId((prev) => {
        if (prev) return prev;
        const def = list.find((n) => n.is_default) ?? list[0];
        return def?.id ?? "";
      });
    } catch {
      // ignore
    }
  }, []);

  const loadFlows = useCallback(async (configFilter?: string) => {
    setLoading(true);
    try {
      const qs = configFilter ? `?whatsappConfigId=${encodeURIComponent(configFilter)}` : "";
      const res = await fetch(`/api/meta-flows${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load Meta flows");
      const data = (await res.json()) as { flows?: MetaFlowRow[] };
      setFlows(data.flows ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load Meta flows");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNumbers();
    void loadFlows();
  }, [loadNumbers, loadFlows]);

  async function handleSync() {
    if (!selectedConfigId) {
      toast.error("Select a WhatsApp number first");
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch("/api/meta-flows/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsappConfigId: selectedConfigId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to sync Meta flows");
        return;
      }
      toast.success(`Synced ${data.synced ?? 0} flow(s) from Meta`);
      await loadFlows();
    } finally {
      setSyncing(false);
    }
  }

  async function openSubmissions(flow: MetaFlowRow) {
    setActiveFlow(flow);
    setSubmissions([]);
    setLoadingSubs(true);
    try {
      const res = await fetch(`/api/meta-flows/${flow.id}/submissions`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to load submissions");
        return;
      }
      setSubmissions((data.submissions ?? []) as FlowSubmissionRow[]);
    } finally {
      setLoadingSubs(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <ClipboardList className="h-6 w-6 text-primary" />
            Meta WhatsApp Flows
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sync native Meta form flows per WABA, send them from the inbox, and export captured submissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedConfigId}
            onChange={(e) => setSelectedConfigId(e.target.value)}
            className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
          >
            {numbers.length === 0 && <option value="">No WhatsApp numbers</option>}
            {numbers.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label} {n.display_phone_number ? `(${n.display_phone_number})` : ""}
              </option>
            ))}
          </select>
          <Button onClick={() => void handleSync()} disabled={syncing || !selectedConfigId}>
            {syncing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Sync from Meta
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : flows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center">
          <ClipboardList className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">No Meta Flows synced yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Select a WhatsApp number above and click &ldquo;Sync from Meta&rdquo; to pull your native WhatsApp Flows.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {flows.map((flow) => (
            <div
              key={flow.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold text-foreground">{flow.name}</h2>
                  <Badge variant="outline" className={statusBadgeClass(flow.status)}>
                    {flow.status}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground font-mono">ID: {flow.meta_flow_id}</p>
                {flow.whatsapp_config && (
                  <p className="text-xs text-muted-foreground">
                    Number: {flow.whatsapp_config.label}
                    {flow.whatsapp_config.display_phone_number
                      ? ` (${flow.whatsapp_config.display_phone_number})`
                      : ""}
                  </p>
                )}
                {Array.isArray(flow.categories) && flow.categories.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {flow.categories.map((cat) => (
                      <span
                        key={cat}
                        className="rounded-md bg-muted px-2 py-0.5 text-[10px] text-muted-foreground"
                      >
                        {cat}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void openSubmissions(flow)}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Submissions ({flow.submission_count})
                </Button>
                {flow.preview_url && (
                  <a
                    href={flow.preview_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    Preview <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Submissions Dialog */}
      <Dialog open={Boolean(activeFlow)} onOpenChange={(o) => !o && setActiveFlow(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <DialogTitle>
                Submissions — {activeFlow?.name}
              </DialogTitle>
              <Button
                size="sm"
                variant="outline"
                disabled={submissions.length === 0 || !activeFlow}
                onClick={() => activeFlow && exportSubmissionsCsv(activeFlow.name, submissions)}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </div>
          </DialogHeader>

          {loadingSubs ? (
            <div className="flex h-36 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          ) : submissions.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No form submissions captured yet.
            </p>
          ) : (
            <div className="max-h-[420px] overflow-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 text-muted-foreground sticky top-0">
                  <tr>
                    <th className="px-3 py-2 font-medium">Submitted</th>
                    <th className="px-3 py-2 font-medium">Contact</th>
                    <th className="px-3 py-2 font-medium">Response Payload</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {submissions.map((sub) => (
                    <tr key={sub.id}>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                        {new Date(sub.submitted_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="font-medium text-foreground">
                          {sub.contact?.name || "Unknown"}
                        </div>
                        <div className="text-muted-foreground">{sub.contact?.phone || "—"}</div>
                      </td>
                      <td className="px-3 py-2">
                        <pre className="whitespace-pre-wrap break-all font-mono text-[11px] text-foreground/90">
                          {JSON.stringify(sub.response_json, null, 2)}
                        </pre>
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
