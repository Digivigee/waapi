"use client";

import { useState } from "react";
import {
  MessageSquare,
  Zap,
  Kanban,
  LineChart,
  Check,
  Send,
  Clock,
  Sparkles,
  GitBranch,
} from "lucide-react";

export function ProductTour() {
  const [activeTab, setActiveTab] = useState<"inbox" | "automations" | "pipelines" | "analytics">(
    "inbox"
  );

  return (
    <section id="product-tour" className="border-b border-border bg-[#09090b] py-20 px-4 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-12">
        {/* Section Heading */}
        <div className="space-y-3">
          <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-400">
            02 —— Product Tour
          </p>
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl text-white">
            The four screens your team will live in
          </h2>
        </div>

        {/* Tab Controls */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-1.5 w-fit">
          <button
            type="button"
            onClick={() => setActiveTab("inbox")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              activeTab === "inbox"
                ? "bg-zinc-800 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>Shared inbox</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("automations")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              activeTab === "automations"
                ? "bg-zinc-800 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Zap className="h-4 w-4" />
            <span>Automations</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("pipelines")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              activeTab === "pipelines"
                ? "bg-zinc-800 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Kanban className="h-4 w-4" />
            <span>Pipelines</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("analytics")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              activeTab === "analytics"
                ? "bg-zinc-800 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <LineChart className="h-4 w-4" />
            <span>Analytics</span>
          </button>
        </div>

        {/* Tab Content Display */}
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
          {/* TAB 1: SHARED INBOX */}
          {activeTab === "inbox" && (
            <>
              <div className="space-y-6 lg:col-span-5">
                <h3 className="text-2xl font-bold text-white sm:text-3xl leading-snug">
                  Never drop a WhatsApp conversation again
                </h3>
                <p className="text-zinc-400 leading-relaxed">
                  Your whole team works from one inbox. Assign, tag and hand off threads without losing context.
                </p>
                <ul className="space-y-3.5 text-sm text-zinc-300">
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Assign threads to an agent or round-robin them</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Internal notes only your team sees</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Unread indicators for urgent replies</span>
                  </li>
                </ul>
              </div>

              <div className="lg:col-span-7">
                {/* Mockup Window */}
                <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-[#121316] shadow-2xl">
                  {/* Top Emerald Glow Line on Window */}
                  <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-[1px] w-3/4 bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
                  <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-14 w-60 bg-emerald-500/10 blur-xl rounded-full" />

                  {/* Window Bar */}
                  <div className="flex items-center gap-2 border-b border-zinc-800/80 bg-zinc-900/60 px-4 py-3 text-xs text-zinc-400">
                    <div className="flex gap-1.5">
                      <div className="h-3 w-3 rounded-full bg-red-500/80" />
                      <div className="h-3 w-3 rounded-full bg-amber-500/80" />
                      <div className="h-3 w-3 rounded-full bg-emerald-500/80" />
                    </div>
                    <span className="ml-2 font-mono text-zinc-500">Inbox · Digivigee API</span>
                  </div>

                  {/* Window Body: Two Column Chat */}
                  <div className="grid grid-cols-12 min-h-[380px]">
                    {/* Contacts List */}
                    <div className="col-span-5 border-r border-zinc-800/80 bg-zinc-950/40 p-3 space-y-2">
                      <div className="rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5 text-xs text-zinc-500">
                        Search conversations...
                      </div>

                      <div className="space-y-1">
                        <div className="rounded-lg border-l-2 border-emerald-500 bg-zinc-800/40 p-2.5 text-xs cursor-pointer">
                          <div className="flex items-center justify-between font-medium text-white">
                            <span>Aisha</span>
                            <span className="text-[10px] text-zinc-400">09:41</span>
                          </div>
                          <p className="mt-1 truncate text-zinc-400">Thanks! Received it.</p>
                        </div>

                        <div className="rounded-lg p-2.5 text-xs text-zinc-400 hover:bg-zinc-900/40">
                          <div className="flex items-center justify-between text-zinc-300">
                            <span className="flex items-center gap-1.5">
                              <span>Diego</span>
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            </span>
                            <span className="text-[10px] text-zinc-500">09:38</span>
                          </div>
                          <p className="mt-1 truncate text-zinc-500">Do you ship to Brazil?</p>
                        </div>

                        <div className="rounded-lg p-2.5 text-xs text-zinc-400 hover:bg-zinc-900/40">
                          <div className="flex items-center justify-between text-zinc-300">
                            <span>Yuki</span>
                            <span className="text-[10px] text-zinc-500">09:12</span>
                          </div>
                          <p className="mt-1 truncate text-zinc-500">Price sheet attached.</p>
                        </div>

                        <div className="rounded-lg p-2.5 text-xs text-zinc-400 hover:bg-zinc-900/40">
                          <div className="flex items-center justify-between text-zinc-300">
                            <span>Luca</span>
                            <span className="text-[10px] text-zinc-500">Mon</span>
                          </div>
                          <p className="mt-1 truncate text-zinc-500">Got it, will test.</p>
                        </div>
                      </div>
                    </div>

                    {/* Chat Area */}
                    <div className="col-span-7 flex flex-col justify-between p-4 bg-zinc-950/20">
                      <div>
                        {/* Conversation Header */}
                        <div className="flex items-center justify-between border-b border-zinc-800/60 pb-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-800 text-xs font-semibold text-zinc-300">
                              A
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-white">Aisha</div>
                              <div className="text-[10px] text-zinc-500">+44 7700 900123</div>
                            </div>
                          </div>
                          <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400 border border-emerald-500/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            Open
                          </span>
                        </div>

                        {/* Messages */}
                        <div className="space-y-3 pt-4 text-xs">
                          <div className="max-w-[80%] rounded-xl rounded-tl-sm bg-zinc-800/80 p-2.5 text-zinc-200">
                            Hi! Is the kit available in large?
                          </div>
                          <div className="ml-auto max-w-[80%] rounded-xl rounded-tr-sm bg-emerald-600/25 border border-emerald-500/30 p-2.5 text-emerald-100">
                            Yes — shipping today 📦
                          </div>
                          <div className="max-w-[80%] rounded-xl rounded-tl-sm bg-zinc-800/80 p-2.5 text-zinc-200">
                            Thanks! Received it.
                          </div>
                        </div>
                      </div>

                      {/* Message Input */}
                      <div className="mt-4 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2">
                        <span className="text-xs text-zinc-500 flex-1">Type a message...</span>
                        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-500 text-zinc-950">
                          <Send className="h-3.5 w-3.5" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: AUTOMATIONS */}
          {activeTab === "automations" && (
            <>
              <div className="space-y-6 lg:col-span-5">
                <h3 className="text-2xl font-bold text-white sm:text-3xl leading-snug">
                  Automate the repetitive, focus on the humans
                </h3>
                <p className="text-zinc-400 leading-relaxed">
                  Build flows that react to WhatsApp events in a visual builder: welcome, chase, route.
                </p>
                <ul className="space-y-3.5 text-sm text-zinc-300">
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Triggers: messages, keywords, tags, schedules</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Actions: templates, tags, deals, webhooks</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Waits, branches and a log of every run</span>
                  </li>
                </ul>
              </div>

              <div className="lg:col-span-7">
                {/* Mockup Window */}
                <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-[#121316] shadow-2xl p-6">
                  {/* Top Emerald Glow Line on Window */}
                  <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-[1px] w-3/4 bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
                  <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-14 w-60 bg-emerald-500/10 blur-xl rounded-full" />

                  {/* Window Bar */}
                  <div className="flex items-center gap-2 border-b border-zinc-800/80 pb-4 text-xs text-zinc-400 mb-6">
                    <div className="flex gap-1.5">
                      <div className="h-3 w-3 rounded-full bg-red-500/80" />
                      <div className="h-3 w-3 rounded-full bg-amber-500/80" />
                      <div className="h-3 w-3 rounded-full bg-emerald-500/80" />
                    </div>
                    <span className="ml-2 font-mono text-zinc-500">Automations · Digivigee API</span>
                  </div>

                  {/* Flow Tree Diagram */}
                  <div className="space-y-3 max-w-lg mx-auto">
                    {/* Node 1 */}
                    <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
                        <Zap className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[10px] font-mono font-semibold uppercase text-emerald-400">
                          Trigger
                        </div>
                        <div className="text-xs font-medium text-white">First message from contact</div>
                      </div>
                    </div>

                    <div className="mx-auto h-4 w-0.5 bg-zinc-800" />

                    {/* Node 2 */}
                    <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300">
                        <MessageSquare className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[10px] font-mono font-semibold uppercase text-zinc-400">
                          Action
                        </div>
                        <div className="text-xs font-medium text-white">
                          Send &ldquo;Hi! 👋 Thanks for reaching out.&rdquo;
                        </div>
                      </div>
                    </div>

                    <div className="mx-auto h-4 w-0.5 bg-zinc-800" />

                    {/* Node 3 */}
                    <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300">
                        <Clock className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[10px] font-mono font-semibold uppercase text-zinc-400">
                          Wait
                        </div>
                        <div className="text-xs font-medium text-white">10 minutes</div>
                      </div>
                    </div>

                    <div className="mx-auto h-4 w-0.5 bg-zinc-800" />

                    {/* Node 4 */}
                    <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300">
                        <GitBranch className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-[10px] font-mono font-semibold uppercase text-zinc-400">
                          Condition
                        </div>
                        <div className="text-xs font-medium text-white">
                          If tag = &ldquo;lead&rdquo; → assign to sales
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 3: PIPELINES */}
          {activeTab === "pipelines" && (
            <>
              <div className="space-y-6 lg:col-span-5">
                <h3 className="text-2xl font-bold text-white sm:text-3xl leading-snug">
                  Turn conversations into revenue
                </h3>
                <p className="text-zinc-400 leading-relaxed">
                  Drag deals through your own stages. The WhatsApp thread is always one click away.
                </p>
                <ul className="space-y-3.5 text-sm text-zinc-300">
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Unlimited pipelines and stages</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Kanban board with drag-and-drop</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Deal value totals per stage</span>
                  </li>
                </ul>
              </div>

              <div className="lg:col-span-7">
                {/* Mockup Window */}
                <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-[#121316] shadow-2xl p-6">
                  {/* Top Emerald Glow Line on Window */}
                  <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-[1px] w-3/4 bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
                  <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-14 w-60 bg-emerald-500/10 blur-xl rounded-full" />

                  {/* Window Bar */}
                  <div className="flex items-center gap-2 border-b border-zinc-800/80 pb-4 text-xs text-zinc-400 mb-6">
                    <div className="flex gap-1.5">
                      <div className="h-3 w-3 rounded-full bg-red-500/80" />
                      <div className="h-3 w-3 rounded-full bg-amber-500/80" />
                      <div className="h-3 w-3 rounded-full bg-emerald-500/80" />
                    </div>
                    <span className="ml-2 font-mono text-zinc-500">Pipelines · Digivigee API</span>
                  </div>

                  {/* Kanban Columns */}
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    {/* Column 1: Lead */}
                    <div className="space-y-2 rounded-xl bg-zinc-950/40 p-2.5 border border-zinc-800/60">
                      <div className="flex items-center justify-between pb-1 text-[11px] font-mono text-zinc-400">
                        <span className="flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                          LEAD
                        </span>
                        <span className="rounded bg-zinc-800 px-1 py-0.2 text-[10px]">2</span>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 p-2.5 shadow">
                        <div className="font-semibold text-white">Acme Co</div>
                        <div className="text-[11px] text-zinc-400">$1,200</div>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 p-2.5 shadow">
                        <div className="font-semibold text-white">Bakery on 3rd</div>
                        <div className="text-[11px] text-zinc-400">$450</div>
                      </div>
                    </div>

                    {/* Column 2: Proposal */}
                    <div className="space-y-2 rounded-xl bg-zinc-950/40 p-2.5 border border-zinc-800/60">
                      <div className="flex items-center justify-between pb-1 text-[11px] font-mono text-zinc-400">
                        <span className="flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                          PROPOSAL
                        </span>
                        <span className="rounded bg-zinc-800 px-1 py-0.2 text-[10px]">3</span>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 p-2.5 shadow">
                        <div className="font-semibold text-white">Nova Studios</div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-zinc-400">$4,800</span>
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-medium text-amber-300">
                            hot
                          </span>
                        </div>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 p-2.5 shadow">
                        <div className="font-semibold text-white">Riveria Hotel</div>
                        <div className="text-[11px] text-zinc-400">$2,100</div>
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 p-2.5 shadow">
                        <div className="font-semibold text-white">Pine &amp; Co</div>
                        <div className="text-[11px] text-zinc-400">$960</div>
                      </div>
                    </div>

                    {/* Column 3: Won */}
                    <div className="space-y-2 rounded-xl bg-zinc-950/40 p-2.5 border border-zinc-800/60">
                      <div className="flex items-center justify-between pb-1 text-[11px] font-mono text-zinc-400">
                        <span className="flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          WON
                        </span>
                        <span className="rounded bg-zinc-800 px-1 py-0.2 text-[10px]">1</span>
                      </div>
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-2.5 shadow">
                        <div className="font-semibold text-white">Lagoon Spa</div>
                        <div className="text-[11px] text-emerald-300 font-medium">$3,200</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 4: ANALYTICS */}
          {activeTab === "analytics" && (
            <>
              <div className="space-y-6 lg:col-span-5">
                <h3 className="text-2xl font-bold text-white sm:text-3xl leading-snug">
                  See what is actually working
                </h3>
                <p className="text-zinc-400 leading-relaxed">
                  Response times, daily volume and pipeline value, live, without building a single chart.
                </p>
                <ul className="space-y-3.5 text-sm text-zinc-300">
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Open conversations and deal value, live</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>Volume over 7, 30 or 90 days</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>First-response time against your target</span>
                  </li>
                </ul>
              </div>

              <div className="lg:col-span-7">
                {/* Mockup Window */}
                <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-[#121316] shadow-2xl p-6">
                  {/* Top Emerald Glow Line on Window */}
                  <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-[1px] w-3/4 bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
                  <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-14 w-60 bg-emerald-500/10 blur-xl rounded-full" />

                  {/* Window Bar */}
                  <div className="flex items-center gap-2 border-b border-zinc-800/80 pb-4 text-xs text-zinc-400 mb-6">
                    <div className="flex gap-1.5">
                      <div className="h-3 w-3 rounded-full bg-red-500/80" />
                      <div className="h-3 w-3 rounded-full bg-amber-500/80" />
                      <div className="h-3 w-3 rounded-full bg-emerald-500/80" />
                    </div>
                    <span className="ml-2 font-mono text-zinc-500">Dashboard · Digivigee API</span>
                  </div>

                  {/* 3 Metric Cards */}
                  <div className="grid grid-cols-3 gap-3 mb-6">
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
                      <div className="text-[10px] font-mono text-zinc-400 uppercase">Open Convos</div>
                      <div className="mt-1 text-2xl font-bold text-white">42</div>
                      <div className="text-[10px] text-emerald-400">+5 today</div>
                    </div>
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
                      <div className="text-[10px] font-mono text-zinc-400 uppercase">New Today</div>
                      <div className="mt-1 text-2xl font-bold text-white">18</div>
                      <div className="text-[10px] text-emerald-400">+3</div>
                    </div>
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
                      <div className="text-[10px] font-mono text-zinc-400 uppercase">Avg Reply</div>
                      <div className="mt-1 text-2xl font-bold text-white">3.2m</div>
                      <div className="text-[10px] text-emerald-400">-0.4m</div>
                    </div>
                  </div>

                  {/* Chart Simulation */}
                  <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400 mb-4">
                      <span className="font-medium text-white">Conversations over time</span>
                      <div className="flex items-center gap-3 text-[11px]">
                        <span className="flex items-center gap-1.5">
                          <span className="h-1 w-3 rounded bg-emerald-400" /> Incoming
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="h-1 w-3 rounded bg-cyan-400" /> Outgoing
                        </span>
                      </div>
                    </div>

                    {/* SVG Chart */}
                    <div className="h-28 w-full">
                      <svg className="h-full w-full overflow-visible" viewBox="0 0 300 80">
                        <defs>
                          <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#10b981" stopOpacity="0.3" />
                            <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>
                        <path
                          d="M0,60 Q40,30 80,50 T160,20 T240,40 T300,10 L300,80 L0,80 Z"
                          fill="url(#chartGrad)"
                        />
                        <path
                          d="M0,60 Q40,30 80,50 T160,20 T240,40 T300,10"
                          fill="none"
                          stroke="#10b981"
                          strokeWidth="2"
                        />
                        <path
                          d="M0,70 Q40,50 80,65 T160,40 T240,55 T300,30"
                          fill="none"
                          stroke="#06b6d4"
                          strokeWidth="2"
                          strokeDasharray="4 2"
                        />
                      </svg>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
