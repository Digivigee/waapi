import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  GitBranch,
  Inbox,
  Kanban,
  Megaphone,
  Shield,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Platform Features Guide",
  description:
    "Learn how to use Digivigee API: Shared Inbox, 24-hour customer care window, Broadcasts, Kanban Pipelines, Visual Flows, and AI Reply Assistant.",
};

const MODULES = [
  {
    title: "Shared Team Inbox",
    icon: Inbox,
    points: [
      "Collaborate across one or more WhatsApp numbers from a single real-time inbox.",
      "Assign conversations to team members, add internal private notes, and filter by open, pending, or closed status.",
      "Supports text, images, videos, documents, voice notes, locations, reactions, and interactive button/list replies.",
    ],
  },
  {
    title: "24-Hour Customer Care Window",
    icon: Shield,
    points: [
      "Meta allows free-form replies only within 24 hours of a customer's last inbound message.",
      "Digivigee API automatically tracks the remaining window and prompts you to send an approved Meta Template once it expires.",
    ],
  },
  {
    title: "Template Broadcasts",
    icon: Megaphone,
    points: [
      "Send approved WhatsApp utility or marketing templates to segmented contact lists.",
      "Track Sent, Delivered, Read, Failed, and Reply counts in real time via Meta delivery webhooks.",
    ],
  },
  {
    title: "Contacts & Kanban Pipelines",
    icon: Kanban,
    points: [
      "Store E.164 normalized phone numbers, tags, companies, and custom notes with automatic deduplication.",
      "Move leads visually across customizable deal stages on the Pipelines board.",
    ],
  },
  {
    title: "Visual Flows & Automations",
    icon: GitBranch,
    points: [
      "Build interactive WhatsApp chatbots with drag-and-drop nodes, quick-reply buttons, list menus, and conditional branches.",
      "Trigger automated follow-ups when new leads arrive or keywords match.",
    ],
  },
  {
    title: "AI Reply Assistant & Knowledge Base",
    icon: Bot,
    points: [
      "Upload your business FAQs and SOPs to the Knowledge Base.",
      "Generate smart reply drafts or enable controlled auto-replies grounded in your own business context.",
    ],
  },
];

export default function FeaturesGuidePage() {
  return (
    <article className="space-y-10 text-zinc-300 leading-relaxed">
      <header className="space-y-3 border-b border-zinc-800/80 pb-6">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-400">
          Platform &amp; Developers • Product Guide
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          Platform Features Guide
        </h1>
        <p className="text-sm text-zinc-400">
          How your sales, support, and marketing teams use Digivigee API every day.
        </p>
      </header>

      <div className="grid gap-5">
        {MODULES.map((mod) => {
          const Icon = mod.icon;
          return (
            <section
              key={mod.title}
              className="rounded-xl border border-zinc-800 bg-[#0d1015] p-6 space-y-3"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-emerald-400">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="text-lg font-bold text-white">{mod.title}</h2>
              </div>
              <ul className="space-y-1.5 text-sm text-zinc-400 list-disc pl-5">
                {mod.points.map((pt) => (
                  <li key={pt}>{pt}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/80 pt-6">
        <Link
          href="/docs/troubleshooting"
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Troubleshooting</span>
        </Link>
        <Link
          href="/docs/public-api"
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:border-emerald-500/40"
        >
          <span>Next: Public REST API</span>
          <ArrowRight className="h-4 w-4 text-emerald-400" />
        </Link>
      </div>
    </article>
  );
}
