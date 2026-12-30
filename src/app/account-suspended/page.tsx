"use client";

import Link from "next/link";
import { Ban, Mail, Phone, ArrowLeft } from "lucide-react";
import { Logo } from "@/components/ui/logo";

export default function AccountSuspendedPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="mb-6 flex items-center justify-center">
        <Logo size="lg" priority />
      </div>
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center shadow-2xl space-y-6">
        <div className="mx-auto h-16 w-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
          <Ban className="h-8 w-8" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Workspace Suspended
          </h1>
          <p className="text-sm text-slate-400">
            This Digivigee API workspace has been paused by the administrator.
          </p>
        </div>

        <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 text-xs text-slate-400 text-left space-y-2">
          <p className="font-semibold text-slate-300">Why was this workspace paused?</p>
          <ul className="list-disc list-inside space-y-1 text-slate-400">
            <li>Subscription plan expired or payment pending.</li>
            <li>Usage limit exceeded or administrative review.</li>
          </ul>
        </div>

        <div className="space-y-3 pt-2">
          <p className="text-xs text-slate-400 font-medium">
            To reactivate your WhatsApp CRM, contact Digivigee API Support:
          </p>
          <div className="flex flex-col gap-2 text-xs">
            <a
              href="mailto:support@digivigee.com"
              className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition font-medium"
            >
              <Mail className="h-4 w-4 text-emerald-400" />
              support@digivigee.com
            </a>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-800">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
