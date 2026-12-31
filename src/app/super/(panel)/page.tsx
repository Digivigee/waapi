"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Users,
  MessageSquare,
  PhoneCall,
  ArrowRight,
  RefreshCw,
  ShieldCheck,
  CreditCard,
  LogIn,
  Server,
  TrendingUp,
} from "lucide-react";

interface OverviewMetrics {
  totalAccounts: number;
  activeAccounts: number;
  suspendedAccounts: number;
  totalUsers: number;
  totalContacts: number;
  totalMessages: number;
  connectedWhatsApp: number;
}

interface TenantItem {
  id: string;
  name: string;
  status: string;
  created_at: string;
  owner_name: string | null;
  owner_email: string | null;
  member_count: number;
  contact_count: number;
  whatsapp_connected: boolean;
  plan_id?: string;
  plan_name?: string;
}

export default function SuperAdminDashboardPage() {
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [recentTenants, setRecentTenants] = useState<TenantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [resOverview, resTenants] = await Promise.all([
        fetch("/api/admin/overview"),
        fetch("/api/admin/tenants?limit=6"),
      ]);

      if (resOverview.ok) {
        setMetrics(await resOverview.json());
      }
      if (resTenants.ok) {
        const data = await resTenants.json();
        setRecentTenants(data.tenants || []);
      }
    } catch (err) {
      console.error("Failed to load super admin overview:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleImpersonate = async (tenant: TenantItem) => {
    if (!confirm(`Switch into "${tenant.name}" workspace as Super Admin?`)) return;
    setImpersonatingId(tenant.id);
    try {
      const res = await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: tenant.id }),
      });
      if (res.ok) {
        window.location.href = "/dashboard";
      } else {
        const err = await res.json();
        alert(err.error || "Failed to switch workspace");
        setImpersonatingId(null);
      }
    } catch {
      alert("Error switching workspace");
      setImpersonatingId(null);
    }
  };

  return (
    <div className="space-y-7">
      {/* Executive Command Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-[#002667]/90 via-[#001E52]/85 to-[#001A45]/95 p-7 shadow-2xl shadow-black/40 backdrop-blur-xl">
        <div className="pointer-events-none absolute top-0 left-1/2 h-[1px] w-3/4 -translate-x-1/2 bg-gradient-to-r from-transparent via-[#06D002]/75 to-transparent" />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#06D002]/30 bg-[#06D002]/10 px-3 py-0.5 text-[11px] font-mono font-semibold text-[#7CFF79]">
              <span className="h-2 w-2 rounded-full bg-[#06D002] animate-pulse" />
              <span>DIGIVIGEE API · SUPER CONTROL PLANE</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Platform Master Dashboard
            </h1>
            <p className="max-w-2xl text-xs text-blue-100/75 sm:text-sm">
              Manage every client business, WhatsApp Cloud API connection, subscription plan, and workspace access from one dedicated command center.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#001A45]/80 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#002667] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh Stats
            </button>
            <Link
              href="/super/tenants"
              className="inline-flex items-center gap-2 rounded-xl bg-[#06D002] px-4 py-2.5 text-xs font-bold text-[#001A45] shadow-lg shadow-[#06D002]/25 transition hover:bg-[#05b802]"
            >
              Manage Clients
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#002667]/50 p-5 backdrop-blur-md shadow-lg shadow-black/20">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-100/70">
              Client Workspaces
            </span>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-400/25 bg-blue-500/15 text-blue-300">
              <Building2 className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 text-3xl font-black tracking-tight text-white">
            {metrics ? metrics.totalAccounts : "—"}
          </div>
          <div className="mt-3 flex items-center gap-3 border-t border-white/10 pt-3 text-[11px]">
            <span className="font-semibold text-[#7CFF79]">
              ● {metrics?.activeAccounts ?? 0} Active
            </span>
            <span className="font-semibold text-red-300">
              ● {metrics?.suspendedAccounts ?? 0} Suspended
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#002667]/50 p-5 backdrop-blur-md shadow-lg shadow-black/20">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-100/70">
              WhatsApp Numbers
            </span>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#06D002]/30 bg-[#06D002]/15 text-[#7CFF79]">
              <PhoneCall className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 text-3xl font-black tracking-tight text-white">
            {metrics ? metrics.connectedWhatsApp : "—"}
          </div>
          <div className="mt-3 flex items-center gap-1.5 border-t border-white/10 pt-3 text-[11px] font-medium text-[#7CFF79]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Multi-WABA Cloud API</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#002667]/50 p-5 backdrop-blur-md shadow-lg shadow-black/20">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-100/70">
              Total Users / Agents
            </span>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-400/25 bg-purple-500/15 text-purple-300">
              <Users className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 text-3xl font-black tracking-tight text-white">
            {metrics ? metrics.totalUsers : "—"}
          </div>
          <div className="mt-3 flex items-center gap-1.5 border-t border-white/10 pt-3 text-[11px] font-medium text-purple-200">
            <Server className="h-3.5 w-3.5" />
            <span>Isolated Multi-Tenant RLS</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#002667]/50 p-5 backdrop-blur-md shadow-lg shadow-black/20">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-100/70">
              Messages Indexed
            </span>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/15 text-amber-300">
              <MessageSquare className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 text-3xl font-black tracking-tight text-white">
            {metrics ? metrics.totalMessages : "—"}
          </div>
          <div className="mt-3 flex items-center gap-1.5 border-t border-white/10 pt-3 text-[11px] font-medium text-amber-200">
            <TrendingUp className="h-3.5 w-3.5" />
            <span>{metrics?.totalContacts ?? 0} total contacts</span>
          </div>
        </div>
      </div>

      {/* Infrastructure Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Database Engine", value: "Supabase PostgreSQL" },
          { label: "Meta Gateway", value: "WhatsApp Cloud API" },
          { label: "Super Portal", value: "api.digivigee.com/super", mono: true },
          { label: "Security", value: "RLS + AES-256-GCM" },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#001A45]/60 p-3.5"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#06D002]" />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-blue-100/55">
                {item.label}
              </div>
              <div
                className={`truncate text-xs font-semibold ${
                  item.mono ? "font-mono text-[#7CFF79]" : "text-white"
                }`}
              >
                {item.value}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Recent Client Workspaces Table */}
      <div className="rounded-3xl border border-white/10 bg-[#001E52]/55 p-6 shadow-xl backdrop-blur-md space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white">Recent Client Workspaces</h2>
            <p className="text-xs text-blue-100/65">
              Click “Login As” to inspect any client workspace directly.
            </p>
          </div>
          <Link
            href="/super/tenants"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#06D002]/30 bg-[#06D002]/10 px-3 py-1.5 text-xs font-bold text-[#7CFF79] transition hover:bg-[#06D002]/20"
          >
            View all {metrics?.totalAccounts ?? 0} clients
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-[#001233]/70 text-[11px] font-semibold uppercase tracking-wider text-blue-100/65">
                <th className="px-4 py-3.5">Workspace</th>
                <th className="px-4 py-3.5">Owner</th>
                <th className="px-4 py-3.5">Team</th>
                <th className="px-4 py-3.5">Plan</th>
                <th className="px-4 py-3.5">WhatsApp</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {recentTenants.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-blue-100/50">
                    {loading ? "Loading client workspaces..." : "No client workspaces yet."}
                  </td>
                </tr>
              ) : (
                recentTenants.map((tenant) => (
                  <tr key={tenant.id} className="transition hover:bg-white/5">
                    <td className="px-4 py-3.5 font-bold text-white">{tenant.name}</td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-blue-50">
                        {tenant.owner_name || "—"}
                      </div>
                      <div className="text-[11px] text-blue-100/60">
                        {tenant.owner_email || "No email"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-blue-100/80">
                      {tenant.member_count} members · {tenant.contact_count} contacts
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-blue-50">
                        <CreditCard className="h-3 w-3 text-[#06D002]" />
                        {tenant.plan_name || "Starter"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      {tenant.whatsapp_connected ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#06D002]/30 bg-[#06D002]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#7CFF79]">
                          ● Connected
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-blue-100/60">
                          Not Setup
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          tenant.status === "active"
                            ? "border border-[#06D002]/30 bg-[#06D002]/15 text-[#7CFF79]"
                            : "border border-red-400/30 bg-red-500/15 text-red-200"
                        }`}
                      >
                        {tenant.status === "active" ? "Active" : "Suspended"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        onClick={() => handleImpersonate(tenant)}
                        disabled={impersonatingId === tenant.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#06D002]/35 bg-[#06D002]/15 px-2.5 py-1.5 text-xs font-bold text-[#7CFF79] transition hover:bg-[#06D002] hover:text-[#001A45] disabled:opacity-50"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        {impersonatingId === tenant.id ? "Entering..." : "Login As"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
