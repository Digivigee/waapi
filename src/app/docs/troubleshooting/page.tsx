import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";

export const metadata: Metadata = {
  title: "WhatsApp Connection Troubleshooting",
  description:
    "Diagnose and fix Meta WhatsApp Cloud API errors, webhook validation failures, and missing inbound messages in Digivigee API.",
};

export default function TroubleshootingPage() {
  return (
    <article className="space-y-10 text-zinc-300 leading-relaxed">
      <header className="space-y-3 border-b border-zinc-800/80 pb-6">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-400">
          Getting Started • Diagnostics
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          WhatsApp Troubleshooting
        </h1>
        <p className="text-sm text-zinc-400">
          Exact causes and quick fixes for webhook validation, Meta error codes, and
          missing inbound messages.
        </p>
      </header>

      {/* Most Common Issue */}
      <section className="rounded-xl border border-amber-500/25 bg-amber-950/15 p-5 space-y-3">
        <div className="flex items-center gap-2 text-amber-300 font-semibold">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <h2>Connected &amp; Sender sees 2 ticks (✓✓), but messages don&apos;t appear in Digivigee API</h2>
        </div>
        <p className="text-sm text-zinc-300">
          Two ticks only mean Meta&apos;s servers received the message. For it to land in
          your Digivigee API Inbox, check these 3 items in order:
        </p>
        <ul className="space-y-2 text-sm text-zinc-300">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <strong>Webhook Verified + <code className="font-mono text-xs">messages</code> Subscribed:</strong>{" "}
              In Meta Developers → WhatsApp → Configuration, ensure your Callback URL is
              saved without errors and the <code className="font-mono text-xs">messages</code>{" "}
              field is toggled <strong>Subscribed</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <strong><code className="font-mono text-xs">META_APP_SECRET</code> matches your Meta App:</strong>{" "}
              If the App Secret in Vercel / <code className="font-mono text-xs">.env</code>{" "}
              is missing or belongs to a different Meta App, Digivigee API rejects every inbound
              webhook with <code className="font-mono text-xs">401 Invalid signature</code>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <strong>WABA Subscribed to App:</strong> Run{" "}
              <strong>Test API Connection</strong> in Digivigee API Settings → WhatsApp. If WABA
              is unsubscribed, click <strong>Save Configuration</strong> again with your
              WABA ID filled in.
            </span>
          </li>
        </ul>
      </section>

      {/* Save Configuration Steps */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-white">What Save Configuration Checks</h2>
        <p className="text-sm text-zinc-400">
          When you click <strong>Save Configuration</strong>, Digivigee API validates your
          credentials against Meta in a fixed sequence:
        </p>
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 bg-zinc-900/70 text-xs uppercase text-zinc-400">
              <tr>
                <th className="px-4 py-3">Step</th>
                <th className="px-4 py-3">Meta Graph API Call</th>
                <th className="px-4 py-3">What It Verifies</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              <tr>
                <td className="px-4 py-3 font-mono text-xs text-emerald-300">verify_number</td>
                <td className="px-4 py-3 font-mono text-xs">GET /&#123;phone_number_id&#125;</td>
                <td className="px-4 py-3 text-zinc-400">Access token can read this phone number</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-xs text-emerald-300">waba_phone_numbers</td>
                <td className="px-4 py-3 font-mono text-xs">GET /&#123;waba_id&#125;/phone_numbers</td>
                <td className="px-4 py-3 text-zinc-400">Phone number belongs to this WABA ID</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-xs text-emerald-300">register</td>
                <td className="px-4 py-3 font-mono text-xs">POST /&#123;phone_number_id&#125;/register</td>
                <td className="px-4 py-3 text-zinc-400">Registers number with Cloud API (when PIN is entered)</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-xs text-emerald-300">subscribe_waba</td>
                <td className="px-4 py-3 font-mono text-xs">POST /&#123;waba_id&#125;/subscribed_apps</td>
                <td className="px-4 py-3 text-zinc-400">Subscribes WABA to your Meta App for webhooks</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Common Meta Error Codes */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-white">Common Meta Error Codes</h2>
        <div className="space-y-3">
          {[
            {
              code: "Code 190 — Access token expired or invalid",
              fix: "You used a 24-hour temporary token or the token was revoked. Generate a permanent System User token in Meta Business Settings → System Users.",
            },
            {
              code: "Code 10 / 200–299 — Token lacks permissions",
              fix: "Grant whatsapp_business_management and whatsapp_business_messaging to the System User AND assign the WhatsApp Account asset to that System User.",
            },
            {
              code: "Code 100 / 33 — Unsupported get request",
              fix: "Phone Number ID or WABA ID is mistyped, or belongs to a different Business Portfolio than the System User token.",
            },
            {
              code: "Code 133010 — Number not registered with Cloud API",
              fix: "Enter your 6-digit Two-Step Verification PIN in Digivigee API Settings → WhatsApp and click Save Configuration.",
            },
            {
              code: "Code 133005 / 136025 — Wrong two-step PIN",
              fix: "Use the exact 6-digit PIN configured in WhatsApp Manager → Phone numbers → Two-step verification.",
            },
            {
              code: "Code 131031 / 368 — Account restricted by Meta",
              fix: "Open Meta Business Manager → Account Quality to inspect the policy restriction and submit an appeal.",
            },
          ].map((item) => (
            <div
              key={item.code}
              className="rounded-xl border border-zinc-800 bg-[#0d1015] p-4 space-y-1"
            >
              <p className="font-mono text-xs sm:text-sm font-semibold text-white">
                {item.code}
              </p>
              <p className="text-sm text-zinc-400">{item.fix}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Footer Nav */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/80 pt-6">
        <Link
          href="/docs/whatsapp-setup"
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>WhatsApp Setup</span>
        </Link>
        <Link
          href="/docs/features"
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:border-emerald-500/40"
        >
          <span>Next: Platform Features</span>
          <ArrowRight className="h-4 w-4 text-emerald-400" />
        </Link>
      </div>
    </article>
  );
}
