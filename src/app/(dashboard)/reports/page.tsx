"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  Loader2,
  Megaphone,
  Printer,
  RefreshCw,
  Star,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { AgentLeaderboardRow, CtwaAdRow } from "@/lib/analytics/phase6";
import type { DigestMetrics } from "@/lib/analytics/server";

interface WhatsAppNumberOption {
  id: string;
  label: string;
  display_phone_number: string | null;
}

interface DigestRow {
  id?: string;
  period_type: "daily" | "weekly";
  period_start: string;
  period_end: string;
  metrics: DigestMetrics;
  created_at?: string;
}

type TabKey = "leaderboard" | "ctwa" | "digests" | "exports";

const EXPORT_ITEMS = [
  { key: "contacts", title: "Contacts", desc: "Leads, phones, emails, lead scores & CTWA attribution." },
  { key: "conversations", title: "Conversations", desc: "Statuses, CSAT, SLA breach flags, response timestamps." },
  { key: "broadcasts", title: "Broadcasts", desc: "Campaign counts, delivery funnel & A/B winners." },
  { key: "orders", title: "Orders", desc: "Order numbers, statuses, GST tax & totals." },
  { key: "deals", title: "Deals", desc: "Pipeline deals, values, statuses & close dates." },
  { key: "leaderboard", title: "Agent Leaderboard", desc: "Aggregated agent response times, CSAT & revenue won." },
] as const;

export default function ReportsPage() {
  const [tab, setTab] = useState<TabKey>("leaderboard");
  const [rangeDays, setRangeDays] = useState<"7" | "30" | "90" | "custom">("30");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [configId, setConfigId] = useState("");
  const [numbers, setNumbers] = useState<WhatsAppNumberOption[]>([]);

  const [leaderboard, setLeaderboard] = useState<AgentLeaderboardRow[]>([]);
  const [ads, setAds] = useState<CtwaAdRow[]>([]);
  const [ctwaTotals, setCtwaTotals] = useState({ leads: 0, hotLeads: 0, dealsWon: 0, wonRevenue: 0 });
  const [digests, setDigests] = useState<DigestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (rangeDays === "custom") {
      if (customFrom) params.set("from", new Date(customFrom).toISOString());
      if (customTo) params.set("to", new Date(`${customTo}T23:59:59.999Z`).toISOString());
    } else {
      const from = new Date(Date.now() - Number(rangeDays) * 86_400_000).toISOString();
      params.set("from", from);
    }
    if (configId) params.set("whatsappConfigId", configId);
    return params.toString();
  }, [rangeDays, customFrom, customTo, configId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQueryString();
      const [lbRes, ctwaRes, digRes] = await Promise.all([
        fetch(`/api/analytics/leaderboard?${qs}`, { cache: "no-store" }),
        fetch(`/api/analytics/ctwa?${qs}`, { cache: "no-store" }),
        fetch("/api/analytics/digests", { cache: "no-store" }),
      ]);
      if (lbRes.ok) {
        const d = await lbRes.json();
        setLeaderboard((d.leaderboard ?? []) as AgentLeaderboardRow[]);
      }
      if (ctwaRes.ok) {
        const d = await ctwaRes.json();
        setAds((d.ads ?? []) as CtwaAdRow[]);
        if (d.totals) setCtwaTotals(d.totals);
      }
      if (digRes.ok) {
        const d = await digRes.json();
        setDigests((d.digests ?? []) as DigestRow[]);
      }
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    fetch("/api/whatsapp/config?limit=100", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.configs)) setNumbers(d.configs as WhatsAppNumberOption[]);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleGenerateDigest(periodType: "daily" | "weekly") {
    setGenerating(true);
    try {
      const res = await fetch("/api/analytics/digests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodType }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to generate digest snapshot");
        return;
      }
      toast.success(`${periodType === "weekly" ? "Weekly" : "Daily"} snapshot generated`);
      await loadData();
    } finally {
      setGenerating(false);
    }
  }

  function downloadExport(type: string) {
    const qs = buildQueryString();
    window.open(`/api/reports/export?type=${encodeURIComponent(type)}&${qs}`, "_blank");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <BarChart3 className="h-6 w-6 text-primary" />
            Reports &amp; Analytics
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Agent performance leaderboard, Click-to-WhatsApp Ads ROI, automated digests, and CSV exports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print Report
          </Button>
          <Button variant="outline" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 print:hidden">
        <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5">
          {(["7", "30", "90", "custom"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRangeDays(r)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                rangeDays === r
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {r === "custom" ? "Custom" : `${r}d`}
            </button>
          ))}
        </div>

        {rangeDays === "custom" && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-8 rounded-md border border-border bg-background px-2 text-xs"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-8 rounded-md border border-border bg-background px-2 text-xs"
            />
          </div>
        )}

        <select
          value={configId}
          onChange={(e) => setConfigId(e.target.value)}
          className="ml-auto h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
        >
          <option value="">All WhatsApp Numbers</option>
          {numbers.map((n) => (
            <option key={n.id} value={n.id}>
              {n.label} {n.display_phone_number ? `(${n.display_phone_number})` : ""}
            </option>
          ))}
        </select>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-2 print:hidden">
        {[
          { key: "leaderboard", label: "Agent Leaderboard", icon: Trophy },
          { key: "ctwa", label: "CTWA Ads ROI", icon: Megaphone },
          { key: "digests", label: "Digests", icon: Calendar },
          { key: "exports", label: "Export Center", icon: FileSpreadsheet },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key as TabKey)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === key
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <>
          {/* 1. Agent Leaderboard */}
          {tab === "leaderboard" && (
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Agent</th>
                    <th className="px-4 py-3">Chats</th>
                    <th className="px-4 py-3">Resolved</th>
                    <th className="px-4 py-3">Avg 1st Reply</th>
                    <th className="px-4 py-3">CSAT</th>
                    <th className="px-4 py-3">SLA Breaches</th>
                    <th className="px-4 py-3">Deals Won</th>
                    <th className="px-4 py-3 text-right">Won Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {leaderboard.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                        No agent activity for the selected period.
                      </td>
                    </tr>
                  ) : (
                    leaderboard.map((row, idx) => (
                      <tr key={row.userId}>
                        <td className="px-4 py-3 font-medium text-muted-foreground">{idx + 1}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">{row.name}</div>
                          <div className="text-xs text-muted-foreground">{row.email || row.role || ""}</div>
                        </td>
                        <td className="px-4 py-3">{row.chatsHandled}</td>
                        <td className="px-4 py-3">{row.resolvedCount}</td>
                        <td className="px-4 py-3">
                          {row.avgFirstResponseMinutes !== null ? `${row.avgFirstResponseMinutes}m` : "—"}
                        </td>
                        <td className="px-4 py-3">
                          {row.avgCsat !== null ? (
                            <span className="inline-flex items-center gap-1 text-amber-400">
                              <Star className="h-3.5 w-3.5 fill-amber-400" />
                              {row.avgCsat.toFixed(2)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className={row.slaBreaches > 0 ? "text-red-400 font-medium" : "text-muted-foreground"}>
                            {row.slaBreaches}
                          </span>
                        </td>
                        <td className="px-4 py-3">{row.dealsWon}</td>
                        <td className="px-4 py-3 text-right font-semibold text-foreground">
                          {row.wonRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 2. CTWA Ads ROI */}
          {tab === "ctwa" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">CTWA Leads</p>
                  <p className="mt-1 text-2xl font-bold text-foreground">{ctwaTotals.leads}</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Hot Leads</p>
                  <p className="mt-1 text-2xl font-bold text-amber-400">{ctwaTotals.hotLeads}</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Deals Won</p>
                  <p className="mt-1 text-2xl font-bold text-primary">{ctwaTotals.dealsWon}</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Won Revenue</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-400">
                    {ctwaTotals.wonRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Ad Headline</th>
                      <th className="px-4 py-3">Ad ID</th>
                      <th className="px-4 py-3">Leads</th>
                      <th className="px-4 py-3">Hot Leads</th>
                      <th className="px-4 py-3">Deals Won</th>
                      <th className="px-4 py-3">Revenue</th>
                      <th className="px-4 py-3 text-right">Conv. %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {ads.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                          No Click-to-WhatsApp ad referrals captured in this period.
                        </td>
                      </tr>
                    ) : (
                      ads.map((ad) => (
                        <tr key={ad.adSourceId}>
                          <td className="px-4 py-3 font-medium text-foreground">{ad.headline}</td>
                          <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{ad.adSourceId}</td>
                          <td className="px-4 py-3">{ad.leadsCount}</td>
                          <td className="px-4 py-3 text-amber-400">{ad.hotLeads}</td>
                          <td className="px-4 py-3">{ad.wonDeals}</td>
                          <td className="px-4 py-3 font-semibold">
                            {ad.wonRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-4 py-3 text-right text-primary font-medium">
                            {ad.conversionRate}%
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. Digests */}
          {tab === "digests" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <Button size="sm" onClick={() => void handleGenerateDigest("daily")} disabled={generating}>
                  {generating && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Generate Daily Snapshot
                </Button>
                <Button size="sm" variant="outline" onClick={() => void handleGenerateDigest("weekly")} disabled={generating}>
                  Generate Weekly Snapshot
                </Button>
              </div>

              {digests.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">
                  No digest snapshots yet. Click &ldquo;Generate Daily Snapshot&rdquo; or let cron build them automatically.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {digests.map((d, idx) => (
                    <div key={d.id ?? idx} className="rounded-xl border border-border bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="uppercase text-[10px]">
                          {d.period_type} Digest
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {new Date(d.period_start).toLocaleDateString()} – {new Date(d.period_end).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <p className="text-muted-foreground">Chats</p>
                          <p className="font-semibold text-foreground">{d.metrics.conversationsCount}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Resolved</p>
                          <p className="font-semibold text-foreground">{d.metrics.resolvedConversations}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">New Contacts</p>
                          <p className="font-semibold text-foreground">{d.metrics.newContacts}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">CTWA Leads</p>
                          <p className="font-semibold text-amber-400">{d.metrics.ctwaLeads}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Deals Won</p>
                          <p className="font-semibold text-primary">{d.metrics.dealsWon}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Orders</p>
                          <p className="font-semibold text-foreground">{d.metrics.ordersCount}</p>
                        </div>
                      </div>
                      {(d.metrics.topAgentName || d.metrics.topAdHeadline) && (
                        <div className="border-t border-border pt-2 text-xs text-muted-foreground space-y-0.5">
                          {d.metrics.topAgentName && (
                            <p>Top Agent: <strong className="text-foreground">{d.metrics.topAgentName}</strong></p>
                          )}
                          {d.metrics.topAdHeadline && (
                            <p>Top CTWA Ad: <strong className="text-foreground">{d.metrics.topAdHeadline}</strong></p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. Export Center */}
          {tab === "exports" && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {EXPORT_ITEMS.map((item) => (
                <div key={item.key} className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 space-y-3">
                  <div>
                    <h3 className="font-semibold text-foreground">{item.title}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => downloadExport(item.key)}>
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </Button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
