"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/ui/logo";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  BookOpen,
  Code2,
  Layers,
  Menu,
  MessageSquare,
  Wrench,
  X,
} from "lucide-react";

const NAV_GROUPS = [
  {
    title: "Getting Started",
    items: [
      {
        title: "Overview & Quickstart",
        href: "/docs",
        icon: BookOpen,
      },
      {
        title: "WhatsApp Cloud Setup",
        href: "/docs/whatsapp-setup",
        icon: MessageSquare,
      },
      {
        title: "Troubleshooting",
        href: "/docs/troubleshooting",
        icon: Wrench,
      },
    ],
  },
  {
    title: "Platform & Developers",
    items: [
      {
        title: "Platform Features Guide",
        href: "/docs/features",
        icon: Layers,
      },
      {
        title: "Public REST API (v1)",
        href: "/docs/public-api",
        icon: Code2,
      },
    ],
  },
];

export function DocsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarContent = (
    <nav className="space-y-7">
      {NAV_GROUPS.map((group) => (
        <div key={group.title} className="space-y-2">
          <p className="px-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {group.title}
          </p>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 border border-transparent"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-emerald-400" : "text-zinc-500"
                      }`}
                    />
                    <span>{item.title}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-2">
        <p className="text-xs font-semibold text-zinc-200">Need help?</p>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Stuck on Meta setup or webhook verification? Reach our team anytime.
        </p>
        <a
          href="mailto:support@digivigee.com"
          className="inline-block text-xs font-medium text-emerald-400 hover:underline"
        >
          support@digivigee.com
        </a>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#07080a] text-zinc-100 flex flex-col selection:bg-emerald-500/30 selection:text-emerald-200">
      {/* Top Navbar */}
      <header className="sticky top-0 z-50 border-b border-zinc-800/80 bg-[#07080a]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden rounded-lg border border-zinc-800 p-2 text-zinc-400 hover:text-white hover:bg-zinc-900"
              aria-label="Toggle docs navigation"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link href="/" className="flex items-center gap-2.5">
              <Logo size="md" forceMode="dark" priority />
              <span className="hidden sm:inline-flex rounded-full border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-0.5 text-[11px] font-mono font-medium text-emerald-400">
                Docs
              </span>
            </Link>
          </div>

          <div className="hidden md:flex items-center gap-6 text-sm text-zinc-400">
            <Link href="/docs" className="hover:text-white transition-colors">
              Quickstart
            </Link>
            <Link href="/docs/whatsapp-setup" className="hover:text-white transition-colors">
              WhatsApp Setup
            </Link>
            <Link href="/docs/public-api" className="hover:text-white transition-colors">
              API Reference
            </Link>
            <Link href="/docs/troubleshooting" className="hover:text-white transition-colors">
              Troubleshooting
            </Link>
          </div>

          <div className="flex items-center gap-2.5">
            <Link href="/login">
              <Button
                variant="ghost"
                size="sm"
                className="text-zinc-400 hover:text-white hover:bg-zinc-800/60"
              >
                Sign in
              </Button>
            </Link>
            <Link href="/signup">
              <Button
                size="sm"
                className="gap-1.5 bg-emerald-500 font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                <span>Get started</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-zinc-800 bg-[#07080a] px-4 py-5">
            {sidebarContent}
          </div>
        )}
      </header>

      {/* Main Grid */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-10 px-4 sm:px-6 py-8 sm:py-10">
        <aside className="hidden lg:block w-64 shrink-0">
          <div className="sticky top-24">{sidebarContent}</div>
        </aside>

        <main className="min-w-0 flex-1 max-w-4xl pb-16">{children}</main>
      </div>

      {/* Footer */}
      <footer className="mt-auto border-t border-zinc-800/80 bg-[#050608] py-8 px-6">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <p>
            © {new Date().getFullYear()}{" "}
            <a href="https://digivigee.com" target="_blank" rel="noreferrer" className="text-zinc-300 hover:underline font-medium">
              DIGIVIGEE
            </a>
            . All rights reserved. · Digivigee API — WhatsApp Business API Platform · Smart Messaging. Seamless Automation.
          </p>
          <div className="flex items-center gap-5">
            <Link href="/" className="hover:text-zinc-300">
              Home
            </Link>
            <Link href="/privacy" className="hover:text-zinc-300">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-zinc-300">
              Terms
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
