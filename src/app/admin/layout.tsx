import { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/ui/logo";
import {
  Users,
  LayoutDashboard,
  FileText,
  ExternalLink,
  ShieldCheck,
  Globe,
  Sparkles,
} from "lucide-react";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Dual-layer authorization: Direct profiles.is_super_admin + RPC fallback
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_super_admin")
    .eq("user_id", user.id)
    .maybeSingle();

  let isSuper = Boolean(profile?.is_super_admin);

  if (!isSuper) {
    const { data: rpcSuper, error: rpcErr } = await supabase.rpc("is_super_admin", {
      p_user_id: user.id,
    });
    if (!rpcErr && rpcSuper) {
      isSuper = true;
    }
  }

  // Unauthorized users are silently redirected to dashboard (they cannot view or probe admin panel)
  if (!isSuper) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500 selection:text-white relative overflow-x-hidden">
      {/* Ambient background glow */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-56 bg-gradient-to-b from-emerald-500/10 via-emerald-500/5 to-transparent blur-3xl pointer-events-none z-0" />

      {/* Top Super Admin Header */}
      <header className="h-16 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl px-6 flex items-center justify-between shrink-0 sticky top-0 z-40">
        <div className="flex items-center gap-7">
          <Link href="/admin" className="flex items-center gap-3 group">
            <Logo variant="symbol" size="sm" className="transition group-hover:scale-105" />
            <div className="flex flex-col">
              <span className="text-sm font-bold tracking-tight text-white flex items-center gap-2">
                Digivigee API
                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  Super Admin
                </span>
              </span>
              <span className="text-[10px] text-slate-400 font-medium tracking-wide">
                Digivigee API Cloud Engine
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1.5 text-xs font-semibold">
            <Link
              href="/admin"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-900 border border-transparent hover:border-slate-800 transition"
            >
              <LayoutDashboard className="h-4 w-4 text-emerald-400" />
              Overview
            </Link>
            <Link
              href="/admin/tenants"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-900 border border-transparent hover:border-slate-800 transition"
            >
              <Users className="h-4 w-4 text-cyan-400" />
              Client Businesses
            </Link>
            <Link
              href="/admin/audit"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-900 border border-transparent hover:border-slate-800 transition"
            >
              <FileText className="h-4 w-4 text-purple-400" />
              Audit Logs
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3.5">
          {/* Domain & Deployment Pill */}
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] font-medium text-slate-300 shadow-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <Globe className="h-3 w-3 text-slate-400" />
            <span className="font-mono text-emerald-300 font-semibold">api.digivigee.com</span>
          </div>

          <Link
            href="/dashboard"
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-700/80 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white transition shadow-sm"
          >
            My Workspace
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
          </Link>

          <div className="h-4 w-px bg-slate-800" />

          {/* User Profile Tile */}
          <div className="flex items-center gap-2.5 pl-1">
            <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center font-bold text-xs text-white uppercase shadow-md shadow-emerald-950/40 ring-1 ring-white/10">
              {user.email ? user.email.slice(0, 2) : "AG"}
            </div>
            <div className="hidden lg:flex flex-col text-left">
              <span className="text-xs font-bold text-white truncate max-w-[130px]">
                {user.email}
              </span>
              <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                <ShieldCheck className="h-2.5 w-2.5" />
                Master Admin
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 p-6 md:p-8 max-w-7xl w-full mx-auto relative z-10">
        {children}
      </main>
    </div>
  );
}
