import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  Layers,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Overview & Quickstart",
  description:
    "Get started with Digivigee API. Connect WhatsApp Business Cloud API, configure webhooks, and automate your team inbox in minutes.",
};

const GUIDES = [
  {
    title: "WhatsApp Cloud Setup",
    description:
      "Connect your Meta Business number, generate a permanent System User token, and wire your webhook in 5 minutes.",
    href: "/docs/whatsapp-setup",
    icon: MessageSquare,
    badge: "Start here",
  },
  {
    title: "Connection Troubleshooting",
    description:
      "Fix webhook validation errors, Meta error codes (190, 100, 133010), and '2 ticks but no message in inbox' issues.",
    href: "/docs/troubleshooting",
    icon: Wrench,
    badge: "Debug",
  },
  {
    title: "Platform Features Guide",
    description:
      "Learn how to use the Shared Inbox, 24-hour window, Broadcasts, Kanban Pipelines, Visual Flows, and AI Assistant.",
    href: "/docs/features",
    icon: Layers,
    badge: "Product",
  },
  {
    title: "Public REST API (v1)",
    description:
      "Send messages, sync contacts, launch broadcasts, and subscribe to outbound webhooks from your own backend.",
    href: "/docs/public-api",
    icon: Code2,
    badge: "Developers",
  },
];

export default function DocsOverviewPage() {
  return (
    <div className="space-y-12">
      {/* Header */}
      <div className="space-y-4 border-b border-zinc-800/80 pb-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-950/40 px-3 py-1 text-xs font-mono text-emerald-400">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Digivigee API • Documentation</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          Welcome to Digivigee API Docs
        </h1>
        <p className="text-base sm:text-lg text-zinc-400 leading-relaxed max-w-2xl">
          Everything you need to connect your official{" "}
          <strong className="text-zinc-200">Meta WhatsApp Business Cloud API</strong>,
          onboard your sales &amp; support team, and automate customer conversations
          with <strong className="text-zinc-200">Digivigee API</strong>.
        </p>
      </div>

      {/* Quickstart Cards */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-white">Explore the Guides</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {GUIDES.map((guide) => {
            const Icon = guide.icon;
            return (
              <Link
                key={guide.href}
                href={guide.href}
                className="group relative flex flex-col justify-between rounded-xl border border-zinc-800 bg-[#0d1015] p-5 transition-all hover:border-emerald-500/40 hover:bg-zinc-900/60"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-emerald-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-[11px] font-mono text-zinc-400">
                      {guide.badge}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-white group-hover:text-emerald-400 transition-colors">
                    {guide.title}
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed">
                    {guide.description}
                  </p>
                </div>
                <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                  <span>Read guide</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 5-Minute Launch Checklist */}
      <section className="rounded-xl border border-zinc-800 bg-[#0d1015] p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          <h2 className="text-lg font-bold text-white">5-Minute Setup Checklist</h2>
        </div>
        <ol className="space-y-3 text-sm text-zinc-300">
          {[
            {
              step: "1. Create your Digivigee API workspace",
              detail: "Sign up at api.digivigee.com and invite your team members under Settings → Team.",
            },
            {
              step: "2. Create a Meta Business App",
              detail: "Add the WhatsApp product in Meta for Developers and generate a permanent System User access token.",
            },
            {
              step: "3. Connect credentials in Digivigee API",
              detail: "Go to Settings → WhatsApp, enter Phone Number ID, WABA ID, Access Token, and a Verify Token, then click Save.",
            },
            {
              step: "4. Configure Meta Webhook",
              detail: "Point Meta's Callback URL to https://api.digivigee.com/api/whatsapp/webhook and subscribe to messages + template events.",
            },
            {
              step: "5. Send a test message",
              detail: "Message your business number from a personal phone and watch it appear in your Digivigee API Inbox in real time.",
            },
          ].map((item) => (
            <li key={item.step} className="flex items-start gap-3">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-white">{item.step}: </span>
                <span className="text-zinc-400">{item.detail}</span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Next Step */}
      <div className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-emerald-400">
            Next Step
          </p>
          <p className="text-base font-semibold text-white mt-0.5">
            WhatsApp Business Cloud API Setup
          </p>
        </div>
        <Link
          href="/docs/whatsapp-setup"
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors"
        >
          <span>Start Setup</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
