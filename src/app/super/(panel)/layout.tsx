import { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  ScrollText,
  ExternalLink,
  ShieldCheck,
  Globe,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/ui/logo";
import { SuperSignOutButton } from "@/components/super/super-sign-out";

export const dynamic = "force-dynamic";

export default async function SuperAdminPanelLayout({
  children,
}: {
  children: ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/super/login");
  }

  // Dual-layer authorization: profiles.is_super_admin + RPC fallback
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_super_admin")
    .eq("user_id", user.id)
    .maybeSingle();

  let isSuper = Boolean(profile?.is_super_admin);

  if (!isSuper) {
    const { data: rpcSuper, error: rpcErr } = await supabase.rpc(
      "is_super_admin",
      { p_user_id: user.id },
    );
    if (!rpcErr && Boolean(rpcSuper)) {
      isSuper = true;
    }
  }

  if (!isSuper) {
    redirect("/dashboard");
  }

  const initials = user.email ? user.email.slice(0, 2).toUpperCase() : "DA";

  return (
    <div className="min-h-screen bg-[#001233] text-slate-100 flex relative overflow-x-hidden">
      {/* Ambient glows */}
      <div className="pointer-events-none fixed top-0 right-0 h-80 w-96 rounded-full bg-[#06D002]/10 blur-3xl z-0" />
      <div className="pointer-events-none fixed bottom-0 left-60 h-72 w-96 rounded-full bg-[#002667]/60 blur-3xl z-0" />

      {/* Dedicated Executive Sidebar */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-white/10 bg-[#001A45]/85 backdrop-blur-xl sticky top-0 h-screen z-30">
        <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
          <Link href="/super" className="flex items-center gap-2.5">
            <Logo variant="symbol" size="sm" forceMode="dark" />
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-extrabold tracking-tight text-white">
                Digivigee API
              </span>
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#7CFF79]">
                Super Console
              </span>
            </div>
          </Link>
        </div>

        <nav className="flex-1 space-y-1.5 p-4 text-xs font-semibold">
          <p className="px-3 pb-1 text-[10px] font-mono uppercase tracking-widest text-blue-200/45">
            Control Plane
          </p>
          <Link
            href="/super"
            className="flex items-center gap-2.5 rounded-xl border border-transparent px-3 py-2.5 text-blue-100/85 transition hover:border-[#06D002]/25 hover:bg-[#002667]/70 hover:text-white"
          >
            <LayoutDashboard className="h-4 w-4 text-[#06D002]" />
            Master Overview
          </Link>
          <Link
            href="/super/tenants"
            className="flex items-center gap-2.5 rounded-xl border border-transparent px-3 py-2.5 text-blue-100/85 transition hover:border-[#06D002]/25 hover:bg-[#002667]/70 hover:text-white"
          >
            <Building2 className="h-4 w-4 text-cyan-300" />
            Client Workspaces
          </Link>
          <Link
            href="/super/audit"
            className="flex items-center gap-2.5 rounded-xl border border-transparent px-3 py-2.5 text-blue-100/85 transition hover:border-[#06D002]/25 hover:bg-[#002667]/70 hover:text-white"
          >
            <ScrollText className="h-4 w-4 text-purple-300" />
            Security & Audit Logs
          </Link>

          <div className="my-4 border-t border-white/10" />

          <p className="px-3 pb-1 text-[10px] font-mono uppercase tracking-widest text-blue-200/45">
            Navigation
          </p>
          <Link
            href="/dashboard"
            className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-blue-100/85 transition hover:bg-[#002667]/70 hover:text-white"
          >
            <span>Open My Workspace</span>
            <ExternalLink className="h-3.5 w-3.5 text-blue-200/60" />
          </Link>
        </nav>

        <div className="border-t border-white/10 p-4 space-y-3">
          <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#001233]/70 p-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#06D002] text-xs font-extrabold text-[#001A45]">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-bold text-white">
                {user.email}
              </div>
              <div className="flex items-center gap-1 text-[10px] font-semibold text-[#7CFF79]">
                <ShieldCheck className="h-3 w-3" />
                Master Admin
              </div>
            </div>
          </div>
          <SuperSignOutButton />
        </div>
      </aside>

      {/* Main Panel Column */}
      <div className="flex min-w-0 flex-1 flex-col relative z-10">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-white/10 bg-[#001A45]/75 px-5 sm:px-8 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex md:hidden items-center gap-2">
              <Logo variant="symbol" size="sm" forceMode="dark" />
              <span className="text-sm font-extrabold text-white">Super</span>
            </div>
            <nav className="flex md:hidden items-center gap-1.5 text-[11px] font-semibold">
              <Link href="/super" className="rounded-lg bg-white/10 px-2.5 py-1.5 text-white">
                Overview
              </Link>
              <Link href="/super/tenants" className="rounded-lg px-2.5 py-1.5 text-blue-100/80 hover:bg-white/10">
                Clients
              </Link>
              <Link href="/super/audit" className="rounded-lg px-2.5 py-1.5 text-blue-100/80 hover:bg-white/10">
                Audit
              </Link>
            </nav>
            <div className="hidden md:flex items-center gap-2 text-xs font-semibold text-blue-100/80">
              <ShieldCheck className="h-4 w-4 text-[#06D002]" />
              <span>Digivigee API · Platform Super Admin Console</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:inline-flex items-center gap-2 rounded-full border border-[#06D002]/30 bg-[#06D002]/10 px-3 py-1 text-[11px] font-mono font-semibold text-[#7CFF79]">
              <span className="h-2 w-2 rounded-full bg-[#06D002] animate-pulse" />
              <Globe className="h-3 w-3" />
              <span>api.digivigee.com/super</span>
            </div>
            <Link
              href="/dashboard"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#002667]/60 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#002667]"
            >
              <span>Workspace</span>
              <ExternalLink className="h-3.5 w-3.5 text-blue-200/70" />
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-5 sm:p-8">
          {children}
        </main>

        <footer className="border-t border-white/10 px-6 py-4 text-center text-[11px] text-blue-100/50">
          © {new Date().getFullYear()}{" "}
          <a href="https://digivigee.com" target="_blank" rel="noreferrer" className="font-semibold text-white hover:underline">
            DIGIVIGEE
          </a>
          . Super Admin Control Plane · api.digivigee.com/super
        </footer>
      </div>
    </div>
  );
}
