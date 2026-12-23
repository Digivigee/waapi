import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui/logo";
import { Button } from "@/components/ui/button";
import { ProductTour } from "@/components/landing/product-tour";
import {
  ArrowRight,
  Check,
  CircleDollarSign,
  Headphones,
  Megaphone,
  ShieldCheck,
  Send,
  Lock,
  ArrowUpRight,
} from "lucide-react";

export const metadata: Metadata = {
  title: "RAASUITE API — WhatsApp Business API Platform by DIGIVIGEE",
  description:
    "Smart Messaging. Seamless Automation. Enterprise WhatsApp Business API Platform by DIGIVIGEE.",
  robots: {
    index: true,
    follow: true,
  },
};

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#001A45] text-slate-100 flex flex-col selection:bg-[#06D002]/30 selection:text-[#06D002]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#001A45]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2">
            <Logo size="md" forceMode="dark" priority />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm text-slate-300">
            <a href="#replace" className="hover:text-white transition-colors">
              Solutions
            </a>
            <a href="#product-tour" className="hover:text-white transition-colors">
              Product Tour
            </a>
            <a href="#compliance" className="hover:text-white transition-colors">
              Security
            </a>
            <Link href="/docs" className="hover:text-white transition-colors">
              Docs
            </Link>
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-white transition-colors">
              Terms
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            <Link href="/login">
              <Button
                variant="ghost"
                size="sm"
                className="text-slate-300 hover:text-white hover:bg-white/10"
              >
                Sign in
              </Button>
            </Link>
            <Link href="/signup">
              <Button
                size="sm"
                className="gap-1.5 bg-[#06D002] font-semibold text-[#001A45] hover:bg-[#0ce608] transition-all shadow-lg shadow-[#06D002]/25"
              >
                <span>Get started</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-white/10 bg-gradient-to-b from-[#002667] via-[#001A45] to-[#001A45] pt-20 pb-16 px-6 sm:pt-28 sm:pb-24">
        {/* Subtle #06D002 Top Accent Line & Glow */}
        <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-[1px] w-3/4 max-w-4xl bg-gradient-to-r from-transparent via-[#06D002]/70 to-transparent" />
        <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-40 w-[640px] bg-[#06D002]/12 blur-3xl rounded-full" />

        {/* Subtle Grid Pattern across Hero with radial fade */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.04] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)]"
          style={{
            backgroundImage: `linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)`,
            backgroundSize: "32px 32px",
          }}
        />

        <div className="relative mx-auto max-w-4xl text-center space-y-6">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 rounded-full border border-[#06D002]/35 bg-[#002667]/70 backdrop-blur-md px-3.5 py-1 text-xs font-mono font-medium text-[#7CFF79] shadow-sm">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#06D002] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#06D002]" />
            </span>
            <span>Smart Messaging. Seamless Automation.</span>
          </div>

          {/* Main Hero Headline */}
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl text-white font-heading leading-[1.12]">
            Run your WhatsApp business from one inbox.
          </h1>

          {/* Subtitle */}
          <p className="mx-auto max-w-2xl text-lg text-slate-300 sm:text-xl leading-relaxed">
            A shared inbox, contacts, pipelines, broadcasts and automations for WhatsApp.{" "}
            <strong className="text-white">RAASUITE API</strong> — WhatsApp Business API Platform by{" "}
            <a href="https://digivigee.com" target="_blank" rel="noreferrer" className="text-[#7CFF79] hover:underline font-semibold">
              DIGIVIGEE
            </a>.
          </p>

          {/* CTAs */}
          <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
            <Link href="/signup">
              <Button
                size="lg"
                className="gap-2 bg-[#06D002] font-semibold text-[#001A45] hover:bg-[#05b802] h-12 px-8 text-base shadow-xl shadow-[#06D002]/25 transition-all hover:scale-[1.02]"
              >
                <span>Get started</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/login">
              <Button
                size="lg"
                variant="outline"
                className="border-white/15 bg-[#002667]/50 text-white hover:bg-[#002667]/80 hover:text-white backdrop-blur-md h-12 px-8 text-base"
              >
                Sign in to account
              </Button>
            </Link>
          </div>

          {/* Hero Mockup Preview */}
          <div className="mx-auto max-w-3xl pt-12">
            <div className="relative overflow-hidden rounded-xl border border-white/15 bg-[#001A45]/75 backdrop-blur-xl shadow-2xl shadow-black/40 text-left">
              {/* Top Green Glow Line on Window */}
              <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-[1px] w-2/3 bg-gradient-to-r from-transparent via-[#06D002]/70 to-transparent" />
              <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-14 w-60 bg-[#06D002]/15 blur-xl rounded-full" />

              {/* Window Bar */}
              <div className="flex items-center gap-2 border-b border-white/10 bg-[#002667]/60 px-4 py-3 text-xs text-blue-100/70">
                <div className="flex gap-1.5">
                  <div className="h-3 w-3 rounded-full bg-red-500/80" />
                  <div className="h-3 w-3 rounded-full bg-amber-500/80" />
                  <div className="h-3 w-3 rounded-full bg-[#06D002]/85" />
                </div>
                <span className="ml-2 font-mono text-blue-100/60">Inbox · RAASUITE API</span>
              </div>

              {/* Chat Window Frame */}
              <div className="grid grid-cols-12 min-h-[300px]">
                {/* Contact List */}
                <div className="col-span-5 border-r border-white/10 bg-[#001538]/60 p-3 space-y-2">
                  <div className="rounded border border-white/10 bg-[#002667]/40 px-2.5 py-1.5 text-xs text-blue-100/50">
                    Search conversations...
                  </div>

                  <div className="space-y-1">
                    <div className="rounded-lg border-l-2 border-[#06D002] bg-[#002667]/60 p-2.5 text-xs">
                      <div className="flex items-center justify-between font-medium text-white">
                        <span>Aisha</span>
                        <span className="text-[10px] text-blue-100/60">09:41</span>
                      </div>
                      <p className="mt-1 truncate text-blue-100/70">Thanks! Received it.</p>
                    </div>

                    <div className="rounded-lg p-2.5 text-xs text-blue-100/70">
                      <div className="flex items-center justify-between text-blue-50">
                        <span className="flex items-center gap-1.5">
                          <span>Diego</span>
                          <span className="h-1.5 w-1.5 rounded-full bg-[#06D002]" />
                        </span>
                        <span className="text-[10px] text-blue-100/50">09:38</span>
                      </div>
                      <p className="mt-1 truncate text-blue-100/55">Do you ship to Brazil?</p>
                    </div>
                  </div>
                </div>

                {/* Active Chat */}
                <div className="col-span-7 flex flex-col justify-between p-4 bg-[#001A45]/40">
                  <div>
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#002667] text-xs font-semibold text-white ring-1 ring-white/15">
                          A
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-white">Aisha</div>
                          <div className="text-[10px] text-blue-100/60">+44 7700 900123</div>
                        </div>
                      </div>
                      <span className="rounded-full bg-[#06D002]/15 px-2 py-0.5 text-[11px] font-medium text-[#7CFF79] border border-[#06D002]/30">
                        ● Open
                      </span>
                    </div>

                    <div className="space-y-3 pt-4 text-xs">
                      <div className="max-w-[85%] rounded-xl rounded-tl-sm bg-[#002667]/80 border border-white/10 p-2.5 text-blue-50">
                        Hi! Is the kit available in large?
                      </div>
                      <div className="ml-auto max-w-[85%] rounded-xl rounded-tr-sm bg-[#06D002]/20 border border-[#06D002]/35 p-2.5 text-white">
                        Yes — shipping today 📦
                      </div>
                      <div className="max-w-[85%] rounded-xl rounded-tl-sm bg-[#002667]/80 border border-white/10 p-2.5 text-blue-50">
                        Thanks! Received it.
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/10 bg-[#002667]/50 px-3 py-2">
                    <span className="text-xs text-blue-100/50 flex-1">Type a message...</span>
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#06D002] text-[#001A45]">
                      <Send className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 01: WHAT YOU REPLACE */}
      <section id="replace" className="border-b border-white/10 bg-gradient-to-b from-[#001A45] to-[#001538] py-20 px-6">
        <div className="mx-auto max-w-6xl space-y-12">
          {/* Section Header */}
          <div className="space-y-3">
            <p className="text-xs font-mono font-semibold uppercase tracking-widest text-[#7CFF79]">
              01 —— What You Replace
            </p>
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl text-white">
              One place for every WhatsApp conversation
            </h2>
            <p className="text-blue-100/75 text-base">
              Stop stitching an inbox, a spreadsheet and a broadcast tool together.
            </p>
          </div>

          {/* 3 Replacement Columns */}
          <div className="grid gap-6 md:grid-cols-3">
            {/* Column 1: Sales */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#002667]/45 backdrop-blur-md p-7 shadow-lg shadow-black/20 hover:border-[#06D002]/35 hover:bg-[#002667]/60 transition-all">
              <div className="space-y-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#06D002]/15 text-[#7CFF79] border border-[#06D002]/25">
                  <CircleDollarSign className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">Sales</h3>
                  <p className="text-sm text-blue-100/70">Turn chats into deals.</p>
                </div>

                <ul className="space-y-3 text-sm text-blue-50/90 pt-2">
                  <li className="flex items-start gap-2.5">
                    <span className="text-[#06D002]">—</span>
                    <span>Pipelines with your own stages and drag-and-drop</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="text-[#06D002]">—</span>
                    <span>Every deal one click from its WhatsApp thread</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="text-[#06D002]">—</span>
                    <span>A contact hub with tags, custom fields and CSV import</span>
                  </li>
                </ul>
              </div>

              <div className="pt-6">
                <a
                  href="#product-tour"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#7CFF79] hover:text-white transition-colors"
                >
                  <span>See it in the tour</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {/* Column 2: Support */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#002667]/45 backdrop-blur-md p-7 shadow-lg shadow-black/20 hover:border-[#06D002]/35 hover:bg-[#002667]/60 transition-all">
              <div className="space-y-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#06D002]/15 text-[#7CFF79] border border-[#06D002]/25">
                  <Headphones className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">Support</h3>
                  <p className="text-sm text-blue-100/70">Answer as a team.</p>
                </div>

                <ul className="space-y-3 text-sm text-blue-50/90 pt-2">
                  <li className="flex items-start gap-2.5">
                    <span className="text-[#06D002]">—</span>
                    <span>One shared inbox with assignment and internal notes</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="text-[#06D002]">—</span>
                    <span>Unread indicators so nothing slips</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="text-[#06D002]">—</span>
                    <span>AI-drafted replies with your own OpenAI or Anthropic key</span>
                  </li>
                </ul>
              </div>

              <div className="pt-6">
                <a
                  href="#product-tour"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#7CFF79] hover:text-white transition-colors"
                >
                  <span>See it in the tour</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {/* Column 3: Marketing */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#002667]/45 backdrop-blur-md p-7 shadow-lg shadow-black/20 hover:border-[#06D002]/35 hover:bg-[#002667]/60 transition-all">
              <div className="space-y-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#06D002]/15 text-[#7CFF79] border border-[#06D002]/25">
                  <Megaphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">Marketing</h3>
                  <p className="text-sm text-blue-100/70">Reach the right people.</p>
                </div>

                <ul className="space-y-3 text-sm text-blue-50/90 pt-2">
                  <li className="flex items-start gap-2.5">
                    <span className="text-[#06D002]">—</span>
                    <span>Broadcasts with Meta-approved templates</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="text-[#06D002]">—</span>
                    <span>Delivery, read and reply tracking</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="text-[#06D002]">—</span>
                    <span>No-code automations that welcome, chase and route</span>
                  </li>
                </ul>
              </div>

              <div className="pt-6">
                <a
                  href="#product-tour"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#7CFF79] hover:text-white transition-colors"
                >
                  <span>See it in the tour</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 02: PRODUCT TOUR */}
      <ProductTour />

      {/* Sleek, Non-cluttered, Ultra-Minimalist Security & Trust Bar */}
      <section id="compliance" className="border-b border-white/10 bg-[#001538] py-12 px-6">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-5 rounded-2xl border border-white/10 bg-[#002667]/45 px-6 py-5 backdrop-blur-md">
            <div className="flex items-center gap-3.5 text-left">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#06D002]/15 text-[#7CFF79] border border-[#06D002]/25 shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Enterprise Security &amp; AI Safety</div>
                <div className="text-xs text-blue-100/70">
                  Google APIs verified · Zero AI NCII tolerance · Isolated multi-tenant databases
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#001A45]/70 px-3 py-1 text-xs text-blue-50">
                <span className="h-1.5 w-1.5 rounded-full bg-[#06D002]" />
                Google Verified
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#001A45]/70 px-3 py-1 text-xs text-blue-50">
                <span className="h-1.5 w-1.5 rounded-full bg-[#06D002]" />
                Meta Cloud API
              </span>
            </div>
          </div>

          <p className="mt-3 text-center text-[11px] text-blue-100/55">
            RAASUITE API strictly complies with Google APIs Terms of Service and Meta WhatsApp Business Policies.
          </p>
        </div>
      </section>

      {/* Ultra-Premium Hero CTA Card */}
      <section className="py-20 px-6 bg-gradient-to-b from-[#001538] to-[#001A45]">
        <div className="mx-auto max-w-5xl">
          <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-[#002667]/85 via-[#001E52]/90 to-[#001A45]/95 px-8 py-20 text-center shadow-2xl shadow-black/40 backdrop-blur-xl">
            {/* Top Green Gradient Glow Line */}
            <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-[1px] w-3/4 bg-gradient-to-r from-transparent via-[#06D002]/70 to-transparent" />
            <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-28 w-96 bg-[#06D002]/15 blur-3xl rounded-full" />

            {/* Subtle Grid Pattern inside */}
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.04]"
              style={{
                backgroundImage: `linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)`,
                backgroundSize: "32px 32px",
              }}
            />

            <div className="relative z-10 mx-auto max-w-3xl space-y-6">
              {/* Badge */}
              <div className="inline-flex items-center gap-2 rounded-full border border-[#06D002]/30 bg-[#06D002]/10 px-3.5 py-1 text-xs font-mono font-medium text-[#7CFF79]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#06D002] animate-pulse" />
                <span>READY WHEN YOU ARE</span>
              </div>

              {/* Title */}
              <h2 className="text-3xl font-extrabold tracking-tight sm:text-5xl text-white leading-tight">
                Ready to run your WhatsApp business from one inbox?
              </h2>

              {/* Subtitle */}
              <p className="mx-auto max-w-2xl text-base text-blue-100/80 sm:text-lg">
                Smart Messaging. Seamless Automation. Powered by{" "}
                <strong className="text-white">RAASUITE API</strong> from{" "}
                <a href="https://digivigee.com" target="_blank" rel="noreferrer" className="text-[#7CFF79] hover:underline font-medium">
                  DIGIVIGEE
                </a>.
              </p>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
                <Link href="/signup">
                  <Button
                    size="lg"
                    className="gap-2 bg-[#06D002] font-semibold text-[#001A45] hover:bg-[#05b802] h-12 px-8 text-base shadow-xl shadow-[#06D002]/25 transition-all hover:scale-[1.02]"
                  >
                    <span>Get started free</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link href="/login">
                  <Button
                    size="lg"
                    variant="outline"
                    className="border-white/15 bg-[#001A45]/70 text-white hover:bg-[#002667]/80 hover:text-white h-12 px-8 text-base"
                  >
                    Sign in to account
                  </Button>
                </Link>
              </div>

              {/* Micro Trust Proof */}
              <div className="pt-6 flex flex-wrap items-center justify-center gap-6 text-xs text-blue-100/70">
                <span className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-[#06D002]" /> Official WhatsApp Cloud API
                </span>
                <span className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-[#06D002]" /> Instant Team Onboarding
                </span>
                <span className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-[#06D002]" /> Enterprise Google Sign-In
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-white/10 bg-[#001A45] py-10 px-6">
        <div className="mx-auto max-w-6xl flex flex-col md:flex-row items-center justify-between gap-6 text-xs text-blue-100/65">
          <div className="flex flex-col items-center md:items-start gap-2">
            <Logo size="md" forceMode="dark" />
            <p className="text-blue-100/80">
              <strong className="text-white">RAASUITE API</strong> — WhatsApp Business API Platform · Smart Messaging. Seamless Automation.
            </p>
            <p>
              © {new Date().getFullYear()}{" "}
              <a
                href="https://digivigee.com"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-white hover:text-[#7CFF79] hover:underline"
              >
                DIGIVIGEE
              </a>
              . All rights reserved.
            </p>
            <p>
              Support:{" "}
              <a href="mailto:support@digivigee.com" className="text-blue-100/85 hover:text-white hover:underline">
                support@digivigee.com
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6">
            <Link href="/docs" className="hover:text-white hover:underline">
              Docs
            </Link>
            <Link href="/privacy" className="hover:text-white hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-white hover:underline">
              Terms of Service
            </Link>
            <Link href="/login" className="hover:text-white hover:underline">
              Login
            </Link>
            <Link href="/signup" className="hover:text-white hover:underline">
              Create Account
            </Link>
            <a href="https://waba.digivigee.com" className="hover:text-white hover:underline">
              waba.digivigee.com
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
