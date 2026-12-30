import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui/logo";
import { Button } from "@/components/ui/button";
import { ArrowLeft, FileText, CheckCircle2, AlertTriangle, Scale } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms of Service for Digivigee API. Read the terms governing use of our platform.",
  robots: {
    index: true,
    follow: true,
  },
};

export default function TermsOfServicePage() {
  const lastUpdated = "November 19, 2026";

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/login" className="flex items-center gap-2">
            <Logo size="md" forceMode="dark" />
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/privacy" className="text-sm text-muted-foreground hover:text-foreground">
              Privacy Policy
            </Link>
            <Link href="/login">
              <Button variant="outline" size="sm" className="gap-2 border-border">
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Login</span>
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Header */}
      <section className="border-b border-border bg-muted/30 py-12 px-6">
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary mb-4">
            <Scale className="h-3.5 w-3.5" />
            <span>User Agreement</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Terms of Service
          </h1>
          <p className="mt-3 text-muted-foreground">
            Digivigee API — Last Updated: {lastUpdated}
          </p>
        </div>
      </section>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-6 py-12">
        <div className="space-y-10 leading-relaxed text-muted-foreground">
          {/* Section 1 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                1
              </span>
              Acceptance of Terms
            </h2>
            <p>
              By accessing, registering for, or using <strong>Digivigee API</strong> (&ldquo;Service,&rdquo; &ldquo;Application,&rdquo; or &ldquo;Platform&rdquo;), 
              operated by <strong>Digivigee API</strong> (&ldquo;Company,&rdquo; &ldquo;we,&rdquo; &ldquo;us,&rdquo; or &ldquo;our&rdquo;), you agree to be bound by these 
              Terms of Service (&ldquo;Terms&rdquo;). If you are using the Service on behalf of an entity or organization, you represent and warrant that you have full authority to bind that entity to these Terms.
            </p>
            <p>
              If you do not agree to all provisions of these Terms, you may not register, access, or use the Service.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                2
              </span>
              Description of Service
            </h2>
            <p>
              Digivigee API is an AI-powered customer relationship management platform built for businesses to connect, manage, and automate communications through the official Meta WhatsApp Business Cloud API.
            </p>
            <p>
              Features include unified shared team inboxes, automated interactive message flows, bulk template broadcast campaigns, customer contact management, team role assignments, pipeline deal tracking, and AI-assisted conversational workflows.
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                3
              </span>
              Account Registration &amp; Security
            </h2>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong className="text-foreground">Accurate Information:</strong> You agree to provide true, accurate, current, and complete registration information during account creation (whether via email or Google OAuth).
              </li>
              <li>
                <strong className="text-foreground">Credential Confidentiality:</strong> You are solely responsible for maintaining the confidentiality of your login credentials and for all activities that occur under your account.
              </li>
              <li>
                <strong className="text-foreground">Notification:</strong> You must promptly notify us at <strong className="text-foreground">support@digivigee.com</strong> if you discover or suspect any unauthorized access or security breach of your account.
              </li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                4
              </span>
              Meta / WhatsApp Policy Compliance
            </h2>
            <p>
              Users connecting their WhatsApp Business Account (WABA) to Digivigee API must strictly comply with all Meta policies, including the{' '}
              <a
                href="https://www.whatsapp.com/legal/business-policy/"
                target="_blank"
                rel="noreferrer"
                className="text-primary underline hover:text-primary/80"
              >
                WhatsApp Business Policy
              </a>{' '}
              and{' '}
              <a
                href="https://www.whatsapp.com/legal/commerce-policy/"
                target="_blank"
                rel="noreferrer"
                className="text-primary underline hover:text-primary/80"
              >
                WhatsApp Commerce Policy
              </a>.
            </p>
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-4 space-y-2 text-sm text-foreground">
              <div className="flex items-center gap-2 font-semibold text-amber-500">
                <AlertTriangle className="h-4 w-4" />
                <span>Strict Spam &amp; Opt-In Requirements</span>
              </div>
              <p className="text-xs text-muted-foreground">
                You must obtain verified opt-in consent from all recipients before transmitting WhatsApp messages. Sending unsolicited commercial spam, harassing messages, or engaging in banned commercial activities via Digivigee API will result in immediate termination of your account without refund.
              </p>
            </div>
          </section>

          {/* Section 5 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                5
              </span>
              Acceptable Use &amp; Restrictions
            </h2>
            <p>You agree not to use the Platform to:</p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li>Violate any local, national, or international laws, regulations, or rules.</li>
              <li>Distribute malware, trojans, phishing links, or defamatory content.</li>
              <li>Attempt to decompile, reverse-engineer, or probe the vulnerability of our application and APIs.</li>
              <li>Bypass or circumvent rate limits, authentication barriers, or security policies.</li>
              <li>Impersonate any individual, brand, or entity without proper authorization.</li>
              <li>
                <strong className="text-foreground">Strict AI NCII Prohibition:</strong> In strict compliance with the Google APIs Terms of Service, you may not use the Service or connected Google APIs to generate, create, process, distribute, or facilitate AI-generated non-consensual intimate imagery (AI NCII), sexually explicit material, child exploitation material, or non-consensual deepfakes. Violations will result in immediate permanent account termination and referral to appropriate legal authorities.
              </li>
            </ul>
          </section>

          {/* Section 6 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                6
              </span>
              Intellectual Property Rights
            </h2>
            <p>
              The Service, including its software, UI design, trademarks, logos, code, documentation, and algorithms, is the exclusive property of <strong>Digivigee API</strong> and its licensors.
            </p>
            <p>
              You retain all ownership rights to the customer data, contacts, and message content that you upload or transmit through your account.
            </p>
          </section>

          {/* Section 7 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                7
              </span>
              Subscriptions, Billing &amp; Cancellations
            </h2>
            <p>
              Certain tiers of the Service may require paid recurring subscriptions. All fees are quoted exclusive of applicable taxes. You may cancel your subscription at any time through your account settings or by contacting billing support. Meta WhatsApp conversation charges levied directly by Meta are billed according to Meta&apos;s published pricing tiers.
            </p>
          </section>

          {/* Section 8 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                8
              </span>
              Disclaimer of Warranties &amp; Limitation of Liability
            </h2>
            <p>
              THE SERVICE IS PROVIDED ON AN &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo; BASIS WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS OR IMPLIED.
            </p>
            <p>
              TO THE MAXIMUM EXTENT PERMITTED BY LAW, Digivigee API SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, INCLUDING LOSS OF PROFITS, DATA, USE, OR GOODWILL, ARISING FROM YOUR ACCESS TO OR USE OF THE SERVICE, OR THIRD-PARTY OUTAGES (INCLUDING META PLATFORMS OR SUPABASE SERVICE INTERRUPTIONS).
            </p>
          </section>

          {/* Section 9 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                9
              </span>
              Termination
            </h2>
            <p>
              We reserve the right to suspend or terminate your account and access to the Service immediately, without prior notice or liability, if you breach these Terms, engage in fraudulent activity, or violate Meta&apos;s WhatsApp messaging rules. You may terminate your account at any time by ceasing all use and requesting account deletion.
            </p>
          </section>

          {/* Section 10 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                10
              </span>
              Contact Information
            </h2>
            <p>
              For legal inquiries, dispute notices, or questions about these Terms, please contact:
            </p>
            <div className="rounded-lg border border-border bg-card p-5 space-y-2">
              <p className="font-semibold text-foreground">Digivigee API — Legal &amp; Compliance Team</p>
              <p>Email: <a href="mailto:support@digivigee.com" className="text-primary hover:underline">support@digivigee.com</a></p>
              <p>Website: <a href="https://api.digivigee.com" className="text-primary hover:underline">https://api.digivigee.com</a></p>
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-card/50 py-8 px-6 text-center text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-4xl flex-col items-center justify-between gap-4 sm:flex-row">
          <p>© {new Date().getFullYear()} Digivigee API. All rights reserved.</p>
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="text-foreground hover:underline">
              Terms of Service
            </Link>
            <Link href="/login" className="hover:underline">
              Login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
