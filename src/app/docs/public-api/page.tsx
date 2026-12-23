import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/docs/copy-button";
import { ArrowLeft, KeyRound, ShieldAlert } from "lucide-react";

export const metadata: Metadata = {
  title: "Public REST API (v1)",
  description:
    "Authenticate with API keys, send WhatsApp messages, manage contacts, launch broadcasts, and verify outbound webhooks with RAASUITE API v1.",
};

export default function PublicApiPage() {
  return (
    <article className="space-y-10 text-zinc-300 leading-relaxed">
      <header className="space-y-3 border-b border-zinc-800/80 pb-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-0.5 text-xs font-mono text-emerald-400">
          REST API • v1 (Stable)
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          Public API (<code className="text-emerald-400 font-mono">/api/v1</code>)
        </h1>
        <p className="text-sm text-zinc-400">
          Drive your RAASUITE API workspace from your own backend, scripts, or automations —
          send WhatsApp messages, manage contacts, launch broadcasts, and receive
          real-time webhook events.
        </p>
      </header>

      {/* Base URL & Auth */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-emerald-400" />
          <span>Authentication</span>
        </h2>
        <p className="text-sm text-zinc-300">
          Create an API key in your dashboard under{" "}
          <strong>Settings → API keys → New API key</strong> (Admins &amp; Owners only).
          The full key is shown once. Pass it as a Bearer token on every request:
        </p>
        <CodeBlock
          title="Authorization Header"
          language="http"
          code={`Authorization: Bearer wacrm_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`}
        />

        <h3 className="text-base font-semibold text-white pt-2">Available Scopes</h3>
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 bg-zinc-900/70 text-xs uppercase text-zinc-400">
              <tr>
                <th className="px-4 py-2.5">Scope</th>
                <th className="px-4 py-2.5">Allows</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-xs sm:text-sm">
              {[
                ["messages:send", "Send WhatsApp text, media, and template messages"],
                ["messages:read", "Read messages and delivery statuses"],
                ["contacts:read", "List and read contacts"],
                ["contacts:write", "Create and update contacts"],
                ["conversations:read", "List and read conversations"],
                ["broadcasts:send", "Launch and inspect broadcast campaigns"],
                ["webhooks:manage", "Register and manage outbound webhooks"],
              ].map(([scope, desc]) => (
                <tr key={scope}>
                  <td className="px-4 py-2.5 font-mono text-emerald-300">{scope}</td>
                  <td className="px-4 py-2.5 text-zinc-400">{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Rate Limits & Envelope */}
      <section className="space-y-3">
        <h2 className="text-xl font-bold text-white">Rate Limits &amp; Response Format</h2>
        <p className="text-sm text-zinc-400">
          Requests are limited to <strong className="text-white">120 requests/minute</strong>{" "}
          per API key. Every response follows a consistent JSON envelope:
        </p>
        <CodeBlock
          title="Success & Error Envelope"
          language="json"
          code={`// Success (2xx)
{ "data": { ... } }

// Error (4xx / 5xx)
{
  "error": {
    "code": "forbidden",
    "message": "This API key is missing the 'messages:send' scope"
  }
}`}
        />
      </section>

      {/* Endpoints */}
      <section className="space-y-6">
        <h2 className="text-xl font-bold text-white">Endpoints</h2>

        <div className="space-y-2">
          <h3 className="text-base font-semibold text-white">
            1. Verify Key — <code className="font-mono text-emerald-400">GET /api/v1/me</code>
          </h3>
          <CodeBlock
            title="cURL"
            language="bash"
            code={`curl https://waba.digivigee.com/api/v1/me \\
  -H "Authorization: Bearer wacrm_live_xxx"`}
          />
        </div>

        <div className="space-y-2">
          <h3 className="text-base font-semibold text-white">
            2. Send Message — <code className="font-mono text-emerald-400">POST /api/v1/messages</code>
          </h3>
          <p className="text-sm text-zinc-400">
            Requires <code className="font-mono text-xs text-emerald-300">messages:send</code>.
            Phone numbers must be in E.164 format with a leading <code className="font-mono">+</code>.
          </p>
          <CodeBlock
            title="Send Text Message"
            language="bash"
            code={`curl -X POST https://waba.digivigee.com/api/v1/messages \\
  -H "Authorization: Bearer wacrm_live_xxx" \\
  -H "Content-Type: application/json" \\
  -d '{
    "to": "+919876543210",
    "type": "text",
    "text": "Hello from RAASUITE API!"
  }'`}
          />
          <CodeBlock
            title="Send Template Message"
            language="json"
            code={`{
  "to": "+919876543210",
  "type": "template",
  "template": {
    "name": "order_update",
    "language": "en_US",
    "params": ["A123"]
  }
}`}
          />
        </div>

        <div className="space-y-2">
          <h3 className="text-base font-semibold text-white">
            3. Contacts — <code className="font-mono text-emerald-400">GET / POST / PATCH /api/v1/contacts</code>
          </h3>
          <p className="text-sm text-zinc-400">
            Supports cursor pagination (<code className="font-mono text-xs">?limit=50&amp;cursor=...</code>),
            search (<code className="font-mono text-xs">?search=</code>), and tag filtering.
            <code className="font-mono text-xs">POST</code> performs find-or-create by phone number.
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="text-base font-semibold text-white">
            4. Conversations — <code className="font-mono text-emerald-400">GET /api/v1/conversations</code>
          </h3>
          <p className="text-sm text-zinc-400">
            Filter by <code className="font-mono text-xs">?status=open|pending|closed</code>{" "}
            and fetch messages via{" "}
            <code className="font-mono text-xs">GET /api/v1/conversations/&#123;id&#125;/messages</code>.
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="text-base font-semibold text-white">
            5. Broadcasts — <code className="font-mono text-emerald-400">POST / GET /api/v1/broadcasts</code>
          </h3>
          <CodeBlock
            title="Launch Broadcast (up to 1,000 recipients per request)"
            language="bash"
            code={`curl -X POST https://waba.digivigee.com/api/v1/broadcasts \\
  -H "Authorization: Bearer wacrm_live_xxx" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "Festive Offer",
    "template_name": "festive_promo",
    "template_language": "en_US",
    "recipients": [
      { "to": "+919876543210", "params": ["Rahul"] }
    ]
  }'`}
          />
        </div>
      </section>

      {/* Outbound Webhooks */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-emerald-400" />
          <span>Outbound Webhooks</span>
        </h2>
        <p className="text-sm text-zinc-400">
          Register an <code className="font-mono text-xs">https://</code> endpoint via{" "}
          <code className="font-mono text-xs text-emerald-300">POST /api/v1/webhooks</code>{" "}
          (scope <code className="font-mono text-xs">webhooks:manage</code>) to receive{" "}
          <code className="font-mono text-xs">message.received</code>,{" "}
          <code className="font-mono text-xs">message.status_updated</code>, and{" "}
          <code className="font-mono text-xs">conversation.created</code> events.
        </p>
        <CodeBlock
          title="Verify X-Wacrm-Signature (Node.js)"
          language="javascript"
          code={`const [, t, v1] = header.match(/t=(\\d+),v1=([0-9a-f]+)/);
const expected = crypto
  .createHmac("sha256", secret)
  .update(\`\${t}.\${rawBody}\`)
  .digest("hex");
const isValid = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1));`}
        />
      </section>

      <div className="flex items-center justify-between border-t border-zinc-800/80 pt-6">
        <Link
          href="/docs/features"
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Platform Features Guide</span>
        </Link>
        <Link
          href="/docs"
          className="text-sm font-medium text-emerald-400 hover:underline"
        >
          Back to Docs Home
        </Link>
      </div>
    </article>
  );
}
