import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock, CopyButton } from "@/components/docs/copy-button";
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Info } from "lucide-react";

export const metadata: Metadata = {
  title: "WhatsApp Setup",
  description:
    "Step-by-step guide to connect Meta WhatsApp Business Cloud API to Digivigee API, configure webhooks, and verify signatures.",
};

const WEBHOOK_URL = "https://api.digivigee.com/api/whatsapp/webhook";

export default function WhatsAppSetupPage() {
  return (
    <article className="space-y-10 text-zinc-300 leading-relaxed">
      {/* Header */}
      <header className="space-y-3 border-b border-zinc-800/80 pb-6">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-400">
          Getting Started • WhatsApp Cloud API
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          WhatsApp Setup
        </h1>
        <p className="text-sm text-zinc-400">
          Connect your official Meta WhatsApp Business Cloud API number to Digivigee API.
        </p>
      </header>

      {/* Intro Callout */}
      <div className="rounded-xl border border-zinc-800 bg-[#0d1015] p-5 space-y-3 text-sm">
        <p>
          Digivigee API talks directly to the official{" "}
          <strong className="text-white">WhatsApp® Business Cloud API (Meta)</strong>. Each
          workspace stores its own{" "}
          <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-emerald-300 font-mono text-xs">
            phone_number_id
          </code>
          ,{" "}
          <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-emerald-300 font-mono text-xs">
            waba_id
          </code>
          , and encrypted{" "}
          <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-emerald-300 font-mono text-xs">
            access_token
          </code>
          .
        </p>
        <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/20 bg-emerald-950/20 p-3.5 text-xs text-emerald-200">
          <Info className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <p>
            <strong>Unlimited WhatsApp numbers per workspace.</strong> Each{" "}
            <code className="font-mono">phone_number_id</code> is globally unique and maps
            to a single workspace (enforced at the API &amp; database layer), while a
            single workspace can connect multiple WhatsApp numbers and WABAs. To let
            multiple team members handle the inbox, invite them under{" "}
            <strong>Settings → Team</strong>.
          </p>
        </div>
      </div>

      {/* On This Page */}
      <nav className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-4 text-xs">
        <p className="font-semibold uppercase tracking-wider text-zinc-400 mb-2">
          On this page
        </p>
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-emerald-400">
          <a href="#prerequisites" className="hover:underline">1. Prerequisites</a>
          <a href="#create-app" className="hover:underline">2. Create Meta App</a>
          <a href="#collect-ids" className="hover:underline">3. Collect IDs &amp; Token</a>
          <a href="#connect-app" className="hover:underline">4. Connect in Digivigee API</a>
          <a href="#configure-webhook" className="hover:underline">5. Configure Webhook</a>
          <a href="#subscribe-events" className="hover:underline">Subscribe to Events</a>
          <a href="#signature" className="hover:underline">6. Signature Verification</a>
          <a href="#test-message" className="hover:underline">7. Send Test Message</a>
        </div>
      </nav>

      {/* Step 1 */}
      <section id="prerequisites" className="space-y-3 scroll-mt-24">
        <h2 className="text-xl font-bold text-white">1. Prerequisites</h2>
        <ul className="space-y-2 text-sm list-disc pl-5 text-zinc-300">
          <li>
            A{" "}
            <a
              href="https://developers.facebook.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-400 hover:underline"
            >
              Meta for Developers
            </a>{" "}
            account.
          </li>
          <li>A Meta Business Manager (Business Portfolio) account.</li>
          <li>
            A phone number that is <strong>not</strong> currently active on the regular
            WhatsApp or WhatsApp Business mobile app. Landlines also work — the number just
            needs to receive an SMS or voice call for OTP verification.
          </li>
        </ul>
      </section>

      {/* Step 2 */}
      <section id="create-app" className="space-y-3 scroll-mt-24">
        <h2 className="text-xl font-bold text-white">2. Create the Meta App</h2>
        <ol className="space-y-2 text-sm list-decimal pl-5 text-zinc-300">
          <li>
            In Meta for Developers, go to <strong>My Apps → Create App</strong>.
          </li>
          <li>
            Select <strong>Other</strong> → <strong>Business</strong> app type.
          </li>
          <li>
            On the app dashboard, under <strong>Add products</strong>, click{" "}
            <strong>Set up</strong> on <strong>WhatsApp</strong>.
          </li>
          <li>Connect your Meta Business Portfolio and accept the terms.</li>
          <li>
            Meta provides a free test number for development. For production, add your own
            business number under <strong>WhatsApp → API Setup → From</strong>.
          </li>
        </ol>
      </section>

      {/* Step 3 */}
      <section id="collect-ids" className="space-y-4 scroll-mt-24">
        <h2 className="text-xl font-bold text-white">3. Collect the IDs and Permanent Token</h2>
        <p className="text-sm text-zinc-400">
          Under <strong>WhatsApp → API Setup</strong>, copy these values:
        </p>

        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 bg-zinc-900/70 text-xs uppercase text-zinc-400">
              <tr>
                <th className="px-4 py-3">Meta Value</th>
                <th className="px-4 py-3">Goes Into (Digivigee API Settings)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              <tr>
                <td className="px-4 py-3 font-medium text-white">Phone number ID</td>
                <td className="px-4 py-3 font-mono text-xs text-emerald-300">
                  Phone Number ID (numeric digits only)
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-white">WhatsApp Business Account ID</td>
                <td className="px-4 py-3 font-mono text-xs text-emerald-300">
                  WABA ID (recommended for auto-subscribing &amp; templates)
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-medium text-white">System User Access Token</td>
                <td className="px-4 py-3 font-mono text-xs text-emerald-300">
                  Permanent Access Token
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-amber-500/20 bg-amber-950/15 p-4 space-y-2 text-sm">
          <div className="flex items-center gap-2 font-semibold text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Do not use the 24-hour Temporary Token in production</span>
          </div>
          <p className="text-xs text-zinc-300">
            The temporary token on API Setup expires after 24 hours. Generate a permanent
            System User token instead:
          </p>
          <ol className="list-decimal pl-5 text-xs space-y-1 text-zinc-300">
            <li>
              Open <strong>Meta Business Settings → Users → System users → Add</strong>.
            </li>
            <li>
              Name it <code className="font-mono text-amber-200">raas-api-system-user</code>{" "}
              and set role to <strong>Admin</strong>.
            </li>
            <li>
              Click <strong>Assign Assets → WhatsApp Accounts</strong>, select your WABA,
              and grant Full Control.
            </li>
            <li>
              Click <strong>Generate new token</strong>, pick your Meta App, select{" "}
              <strong>Never expire</strong>, and enable{" "}
              <code className="font-mono text-emerald-300">whatsapp_business_management</code>{" "}
              and{" "}
              <code className="font-mono text-emerald-300">whatsapp_business_messaging</code>.
            </li>
            <li>Copy the token immediately — Meta shows it only once.</li>
          </ol>
        </div>
      </section>

      {/* Step 4 */}
      <section id="connect-app" className="space-y-3 scroll-mt-24">
        <h2 className="text-xl font-bold text-white">4. Connect it inside Digivigee API</h2>
        <ol className="space-y-2 text-sm list-decimal pl-5 text-zinc-300">
          <li>
            Sign in to your Digivigee API workspace and go to{" "}
            <strong>Settings → WhatsApp</strong>.
          </li>
          <li>
            Enter your <strong>Phone Number ID</strong>, <strong>WABA ID</strong>, and{" "}
            <strong>Permanent Access Token</strong> from Step 3.
          </li>
          <li>
            <strong>Meta App Secret (if using your own Meta App):</strong> Copy your{" "}
            <strong>App Secret</strong> from{" "}
            <strong>Meta for Developers → App Settings → Basic</strong> and paste it into
            the <strong>Meta App Secret</strong> field. Digivigee API encrypts it per workspace so
            incoming webhooks are verified automatically — no server env edits needed.
          </li>
          <li>
            Enter any custom <strong>Verify Token</strong> (for example:{" "}
            <code className="font-mono text-emerald-300">raas_verify_my_secret_123</code>
            ) — you will paste this exact string into Meta in the next step.
          </li>
          <li>
            Click <strong>Save Configuration</strong>. Digivigee API encrypts your tokens with{" "}
            <code className="font-mono text-xs">AES-256-GCM</code> before storing them.
          </li>
        </ol>
      </section>

      {/* Step 5 */}
      <section id="configure-webhook" className="space-y-4 scroll-mt-24">
        <h2 className="text-xl font-bold text-white">5. Configure the Webhook in Meta</h2>
        <p className="text-sm text-zinc-400">
          In Meta for Developers, open <strong>WhatsApp → Configuration → Webhook</strong>{" "}
          and click <strong>Edit</strong>:
        </p>

        <div className="rounded-xl border border-zinc-800 bg-[#0d1015] p-4 space-y-3 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Production Callback URL
            </p>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2">
              <code className="font-mono text-xs sm:text-sm text-emerald-400 break-all">
                {WEBHOOK_URL}
              </code>
              <CopyButton text={WEBHOOK_URL} />
            </div>
          </div>
          <p className="text-xs text-zinc-400">
            <strong>Local development:</strong> run{" "}
            <code className="font-mono text-zinc-200">npx ngrok http 3000</code> and use{" "}
            <code className="font-mono text-zinc-200">
              https://&lt;your-subdomain&gt;.ngrok.app/api/whatsapp/webhook
            </code>
            .
          </p>
          <p className="text-xs text-zinc-400">
            <strong>Verify token:</strong> paste the exact same Verify Token you saved in
            Step 4, then click <strong>Verify and save</strong>.
          </p>
        </div>

        <div id="subscribe-events" className="space-y-3 pt-2 scroll-mt-24">
          <h3 className="text-lg font-semibold text-white">Subscribe to Webhook Events</h3>
          <p className="text-sm text-zinc-400">
            Under <strong>Webhook fields</strong>, click <strong>Manage</strong> and toggle
            these <strong>4 fields</strong> to <strong>Subscribed</strong>:
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2 text-sm">
            {[
              {
                name: "messages",
                desc: "Delivers inbound customer messages, replies, and sent/delivered/read statuses.",
              },
              {
                name: "message_template_status_update",
                desc: "Syncs template approval or rejection status in real time.",
              },
              {
                name: "message_template_quality_update",
                desc: "Keeps template quality score updates in sync.",
              },
              {
                name: "message_template_components_update",
                desc: "Captures Meta auto-edits to template components.",
              },
            ].map((field) => (
              <div
                key={field.name}
                className="flex items-start gap-2.5 rounded-lg border border-zinc-800 bg-[#0d1015] p-3"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <code className="font-mono text-xs font-semibold text-white">
                    {field.name}
                  </code>
                  <p className="text-xs text-zinc-400 mt-0.5">{field.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Step 6 */}
      <section id="signature" className="space-y-3 scroll-mt-24">
        <h2 className="text-xl font-bold text-white">
          6. Signature Verification (Required for Self-Hosted / Vercel)
        </h2>
        <p className="text-sm text-zinc-300">
          Every inbound webhook from Meta is signed with an{" "}
          <code className="font-mono text-xs text-emerald-300">X-Hub-Signature-256</code>{" "}
          HMAC header. Digivigee API verifies this signature on every request and rejects
          unverified payloads with <code className="font-mono text-xs">401</code>.
        </p>
        <CodeBlock
          title=".env / Vercel Environment Variable"
          language="env"
          code={`# Find this in Meta for Developers -> App Settings -> Basic -> App Secret
META_APP_SECRET=your_meta_app_secret_here

# Hosting multiple Meta Apps on one Digivigee API instance? Separate secrets with commas:
# META_APP_SECRET=secret_app_1,secret_app_2`}
        />
      </section>

      {/* Step 7 */}
      <section id="test-message" className="space-y-3 scroll-mt-24">
        <h2 className="text-xl font-bold text-white">7. Send a Test Message</h2>
        <ol className="space-y-2 text-sm list-decimal pl-5 text-zinc-300">
          <li>
            Send a WhatsApp message from your personal phone to your connected business
            number (or use Meta&apos;s <strong>Send message</strong> button on API Setup).
          </li>
          <li>
            Open <strong>Inbox</strong> in Digivigee API — the message should appear within 1–2
            seconds.
          </li>
          <li>Reply from Digivigee API and verify it arrives on your phone.</li>
        </ol>
        <p className="text-sm text-zinc-400">
          Nothing showing up? Check the{" "}
          <Link href="/docs/troubleshooting" className="text-emerald-400 hover:underline">
            Troubleshooting guide
          </Link>
          .
        </p>
      </section>

      {/* Footer Nav */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/80 pt-6">
        <Link
          href="/docs"
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Overview &amp; Quickstart</span>
        </Link>
        <Link
          href="/docs/troubleshooting"
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:border-emerald-500/40"
        >
          <span>Next: Troubleshooting</span>
          <ArrowRight className="h-4 w-4 text-emerald-400" />
        </Link>
      </div>
    </article>
  );
}
