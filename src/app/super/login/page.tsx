"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Lock,
  Mail,
  ArrowRight,
  Loader2,
  AlertTriangle,
  Globe,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Logo } from "@/components/ui/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SuperAdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInErr || !data.user) {
        setError(signInErr?.message || "Invalid email or password.");
        setLoading(false);
        return;
      }

      // Verify platform Super Admin privilege before entering /super
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_super_admin")
        .eq("user_id", data.user.id)
        .maybeSingle();

      let isSuper = Boolean(profile?.is_super_admin);

      if (!isSuper) {
        const { data: rpcSuper, error: rpcErr } = await supabase.rpc(
          "is_super_admin",
          { p_user_id: data.user.id },
        );
        if (!rpcErr && Boolean(rpcSuper)) {
          isSuper = true;
        }
      }

      if (!isSuper) {
        await supabase.auth.signOut();
        setError(
          "Access denied: This account does not have Super Admin privileges.",
        );
        setLoading(false);
        return;
      }

      window.location.href = "/super";
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to sign in.");
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#001233] px-4 py-10 text-white">
      {/* Subtle Navy Grid Background */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />

      {/* Ambient Brand Glows */}
      <div className="pointer-events-none fixed -top-24 left-1/2 h-80 w-[640px] -translate-x-1/2 rounded-full bg-[#06D002]/15 blur-3xl" />
      <div className="pointer-events-none fixed -bottom-24 right-1/4 h-72 w-[500px] rounded-full bg-[#002667]/80 blur-3xl" />

      <div className="relative z-10 w-full max-w-md space-y-6">
        {/* Top Brand + Control Plane Pill */}
        <div className="flex flex-col items-center gap-3 text-center">
          <Logo size="lg" forceMode="dark" priority />
          <div className="inline-flex items-center gap-2 rounded-full border border-[#06D002]/30 bg-[#06D002]/10 px-3.5 py-1 text-[11px] font-mono font-semibold tracking-wide text-[#7CFF79]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>SUPER ADMIN PORTAL · api.digivigee.com/super</span>
          </div>
        </div>

        {/* Glassmorphism Executive Login Card */}
        <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#001E52]/75 p-7 sm:p-8 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <div className="pointer-events-none absolute top-0 left-1/2 h-[1px] w-2/3 -translate-x-1/2 bg-gradient-to-r from-transparent via-[#06D002]/80 to-transparent" />

          <div className="mb-6 space-y-1.5 text-center">
            <h1 className="text-2xl font-extrabold tracking-tight text-white">
              Master Control Sign In
            </h1>
            <p className="text-xs text-blue-100/70">
              Authorized Digivigee platform administrators only.
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-xs text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="super-email" className="text-xs font-semibold text-blue-50">
                Admin Email
              </Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-200/50" />
                <Input
                  id="super-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="admin@digivigee.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-11 border-white/15 bg-[#001233]/80 pl-10 text-sm text-white placeholder:text-blue-200/40 focus-visible:border-[#06D002]/60 focus-visible:ring-[#06D002]/30"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="super-password" className="text-xs font-semibold text-blue-50">
                Password
              </Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-200/50" />
                <Input
                  id="super-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Enter admin password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 border-white/15 bg-[#001233]/80 pl-10 text-sm text-white placeholder:text-blue-200/40 focus-visible:border-[#06D002]/60 focus-visible:ring-[#06D002]/30"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="mt-2 h-11 w-full gap-2 rounded-xl bg-[#06D002] text-sm font-bold text-[#001A45] shadow-lg shadow-[#06D002]/25 transition hover:bg-[#05b802] hover:scale-[1.01] disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying access...</span>
                </>
              ) : (
                <>
                  <span>Enter Super Admin Console</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-[11px] text-blue-100/60">
            <span className="inline-flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-[#06D002]" />
              <span className="font-mono">api.digivigee.com</span>
            </span>
            <Link href="/login" className="font-medium text-blue-100/80 hover:text-[#7CFF79] hover:underline">
              Client Workspace Login →
            </Link>
          </div>
        </div>

        <p className="text-center text-[11px] text-blue-100/50">
          © {new Date().getFullYear()}{" "}
          <a href="https://digivigee.com" target="_blank" rel="noreferrer" className="font-semibold text-white hover:underline">
            DIGIVIGEE
          </a>
          . All super admin actions are logged.
        </p>
      </div>
    </div>
  );
}
