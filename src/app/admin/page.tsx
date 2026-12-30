"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Users,
  MessageSquare,
  PhoneCall,
  CheckCircle2,
  Ban,
  ArrowRight,
  RefreshCw,
  TrendingUp,
  ShieldCheck,
  CreditCard,
  Sparkles,
  Server,
  Activity,
  LogIn,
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

export default function AdminOverviewPage() {
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [recentTenants, setRecentTenants] = useState<TenantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [resOverview, resTenants] = await Promise.all([
        fetch("/api/admin/overview"),
        fetch("/api/admin/tenants?limit=5"),
      ]);

      if (resOverview.ok) {
        const data = await resOverview.json();
        setMetrics(data);
      }

      if (resTenants.ok) {
        const data = await resTenants.json();
        setRecentTenants(data.tenants || []);
      }
    } catch (err) {
      console.error("Failed to load admin overview:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleImpersonate = async (tenant: TenantItem) => {
    if (!confirm(`Switch to "${tenant.name}" workspace as Super Admin?`)) return;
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
    } catch (err) {
      console.error("Impersonation error:", err);
      alert("Error switching workspace");
      setImpersonatingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Executive Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-800/80 bg-gradient-to-r from-slate-900/90 via-slate-900/60 to-emerald-950/40 p-7 shadow-2xl backdrop-blur-xl">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                Digivigee API Super Control Plane
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Agency Master Overview
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm max-w-2xl leading-relaxed">
              Global multi-tenant command center. Monitor live client onboarding, active WhatsApp connections, and subscription metrics across all client businesses.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={loadData}
              disabled={loading}
              className="flex items-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 hover:text-white hover:bg-slate-850 hover:border-slate-700 transition shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Sync Telemetry
            </button>
            <Link
              href="/admin/tenants"
              className="flex items-center gap-2 text-xs font-bold px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-950/50 transition ring-1 ring-white/15"
            >
              Manage All Workspaces
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Businesses */}
        <div className="relative overflow-hidden bg-slate-900/60 border border-slate-800/80 p-5 rounded-2xl shadow-sm hover:border-slate-700/80 transition group backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Total Businesses
            </span>
            <div className="h-10 w-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 group-hover:scale-105 transition">
              <Building2 className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-black text-white tracking-tight">
              {metrics ? metrics.totalAccounts : "—"}
            </span>
            <span className="text-xs text-slate-400">client accounts</span>
          </div>
          <div className="mt-4 flex items-center gap-3 text-[11px] text-slate-400 border-t border-slate-800/60 pt-3">
            <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {metrics?.activeAccounts ?? 0} Active
            </span>
            <span className="text-slate-600">•</span>
            <span className="flex items-center gap-1.5 text-red-400 font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
              {metrics?.suspendedAccounts ?? 0} Suspended
            </span>
          </div>
        </div>

        {/* WhatsApp Connected */}
        <div className="relative overflow-hidden bg-slate-900/60 border border-slate-800/80 p-5 rounded-2xl shadow-sm hover:border-slate-700/80 transition group backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              WhatsApp Active
            </span>
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 group-hover:scale-105 transition">
              <PhoneCall className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-black text-white tracking-tight">
              {metrics ? metrics.connectedWhatsApp : "—"}
            </span>
            <span className="text-xs text-slate-400">connected numbers</span>
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-[11px] text-emerald-300 font-medium border-t border-slate-800/60 pt-3">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>100% BYOW Direct Meta Billing</span>
          </div>
        </div>

        {/* Total Users / Agents */}
        <div className="relative overflow-hidden bg-slate-900/60 border border-slate-800/80 p-5 rounded-2xl shadow-sm hover:border-slate-700/80 transition group backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Total Agents
            </span>
            <div className="h-10 w-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 group-hover:scale-105 transition">
              <Users className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-black text-white tracking-tight">
              {metrics ? metrics.totalUsers : "—"}
            </span>
            <span className="text-xs text-slate-400">active team seats</span>
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-[11px] text-purple-300 font-medium border-t border-slate-800/60 pt-3">
            <Sparkles className="h-3.5 w-3.5 text-purple-400 shrink-0" />
            <span>Multi-Agent Inbox Active</span>
          </div>
        </div>

        {/* Total Messages Exchanged */}
        <div className="relative overflow-hidden bg-slate-900/60 border border-slate-800/80 p-5 rounded-2xl shadow-sm hover:border-slate-700/80 transition group backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Messages Indexed
            </span>
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 group-hover:scale-105 transition">
              <MessageSquare className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-black text-white tracking-tight">
              {metrics ? metrics.totalMessages : "—"}
            </span>
            <span className="text-xs text-slate-400">conversations logged</span>
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-[11px] text-amber-300 font-medium border-t border-slate-800/60 pt-3">
            <TrendingUp className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span>{metrics?.totalContacts ?? 0} customer contacts</span>
          </div>
        </div>
      </div>

      {/* Real-time Infrastructure Health Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-slate-900/40 border border-slate-800/70 flex items-center gap-3">
          <div className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">
              PostgreSQL Engine
            </span>
            <span className="text-xs font-semibold text-white">Supabase Mumbai (ap-south-1)</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-900/40 border border-slate-800/70 flex items-center gap-3">
          <div className="h-2 w-2 rounded-full bg-emerald-400" />
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">
              Meta Cloud Gateway
            </span>
            <span className="text-xs font-semibold text-white">Graph API v21.0 Live</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-900/40 border border-slate-800/70 flex items-center gap-3">
          <div className="h-2 w-2 rounded-full bg-purple-400" />
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">
              Production Host
            </span>
            <span className="text-xs font-semibold font-mono text-emerald-300">api.digivigee.com</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-900/40 border border-slate-800/70 flex items-center gap-3">
          <div className="h-2 w-2 rounded-full bg-emerald-400" />
          <div className="flex flex-col">
            <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">
              Multi-Tenant Isolation
            </span>
            <span className="text-xs font-semibold text-white">RLS Active (37 Policies)</span>
          </div>
        </div>
      </div>

      {/* Recent Client Workspaces */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-3xl p-6 md:p-7 shadow-xl backdrop-blur-md space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              Recent Client Workspaces
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300">
                Latest 5
              </span>
            </h2>
            <p className="text-slate-400 text-xs mt-0.5">
              Live businesses currently registered on Digivigee API
            </p>
          </div>
          <Link
            href="/admin/tenants"
            className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20 transition"
          >
            View all {metrics?.totalAccounts ?? 0} businesses
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-800/80">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 text-[11px] uppercase tracking-wider bg-slate-950/60 font-semibold">
                <th className="py-3.5 px-4">Workspace</th>
                <th className="py-3.5 px-4">Owner</th>
                <th className="py-3.5 px-4">Team</th>
                <th className="py-3.5 px-4">Plan</th>
                <th className="py-3.5 px-4">WhatsApp</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {recentTenants.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-slate-500 text-xs">
                    {loading ? "Loading clients..." : "No client businesses registered yet."}
                  </td>
                </tr>
              ) : (
                recentTenants.map((tenant) => (
                  <tr key={tenant.id} className="hover:bg-slate-800/30 transition text-xs">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-slate-200 shrink-0 text-xs">
                          {tenant.name.slice(0, 1).toUpperCase()}
                        </div>
                        <span className="font-bold text-white text-sm">
                          {tenant.name}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-slate-300">
                      <div className="flex flex-col">
                        <span className="font-semibold text-slate-200">
                          {tenant.owner_name || "—"}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {tenant.owner_email || "No email"}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-slate-300">
                      <div>{tenant.member_count} team members</div>
                      <div className="text-[10px] text-slate-500">
                        {tenant.contact_count} contacts
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          tenant.plan_id === "agency"
                            ? "bg-purple-500/15 text-purple-300 border border-purple-500/30"
                            : tenant.plan_id === "pro"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-blue-500/15 text-blue-300 border border-blue-500/30"
                        }`}
                      >
                        <CreditCard className="h-3 w-3" />
                        {tenant.plan_name || "Starter Plan"}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      {tenant.whatsapp_connected ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Live Connected
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                          Not Setup
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      {tenant.status === "active" ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-500/10 text-red-300 border border-red-500/30">
                          Suspended
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => handleImpersonate(tenant)}
                        disabled={impersonatingId === tenant.id}
                        className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg bg-emerald-600/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-600 hover:text-white transition disabled:opacity-50"
                        title="Open workspace as this client"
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
