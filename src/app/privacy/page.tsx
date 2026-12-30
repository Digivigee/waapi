import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui/logo";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Shield, Lock, Eye, FileText, CheckCircle2 } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy for Digivigee API. Learn how we collect, use, and protect your data.",
  robots: {
    index: true,
    follow: true,
  },
};

export default function PrivacyPolicyPage() {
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
            <Link href="/terms" className="text-sm text-muted-foreground hover:text-foreground">
              Terms of Service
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
            <Shield className="h-3.5 w-3.5" />
            <span>Official Legal Document</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Privacy Policy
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
              Introduction
            </h2>
            <p>
              Welcome to <strong>Digivigee API</strong> (&ldquo;we,&rdquo; &ldquo;us,&rdquo; or &ldquo;our&rdquo;), operated by <strong>Digivigee API</strong>. 
              We are committed to protecting your privacy and ensuring your personal information is handled in a safe, transparent, and responsible manner.
            </p>
            <p>
              This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you visit or use our website 
              (<strong>https://api.digivigee.com</strong>), our application, and our customer relationship management (CRM) services, including our integrations with the Meta WhatsApp Business Platform and Google Authentication.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                2
              </span>
              Information We Collect
            </h2>
            <p>We collect information to provide, maintain, and improve our CRM services. This includes:</p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong className="text-foreground">Account Information:</strong> When you register an account, we collect your name, email address, password, organization/company name, and billing details.
              </li>
              <li>
                <strong className="text-foreground">Google OAuth Information:</strong> When you choose to authenticate via Google Sign-In, we receive access to your basic Google profile information, specifically your name, primary email address, and profile avatar URL. We do not access your Google passwords or any other Google account services without explicit consent.
              </li>
              <li>
                <strong className="text-foreground">WhatsApp Business API Data:</strong> In providing CRM messaging services, we process customer contact records, phone numbers, WhatsApp message delivery statuses, template communications, and conversation transcripts initiated through your connected WhatsApp Business Account (WABA).
              </li>
              <li>
                <strong className="text-foreground">Technical &amp; Usage Data:</strong> We automatically log device information, IP address, browser type, operating system, and interactions with our application to troubleshoot errors, improve platform security, and analyze performance.
              </li>
            </ul>
          </section>

          {/* Section 3 - Google Limited Use Notice */}
          <section className="rounded-xl border border-primary/20 bg-primary/5 p-6 space-y-4">
            <div className="flex items-center gap-2 text-primary font-semibold text-lg">
              <Lock className="h-5 w-5" />
              <span>Google API Services User Data Policy Compliance</span>
            </div>
            <p className="text-foreground text-sm font-medium">
              Digivigee API&apos;s use and transfer of information received from Google APIs to any other app will adhere to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noreferrer"
                className="text-primary underline hover:text-primary/80"
              >
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements.
            </p>
            <ul className="list-disc pl-6 text-sm space-y-1.5">
              <li>We only request the minimum Google OAuth scopes required for user authentication: <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">openid</code>, <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">email</code>, and <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">profile</code>.</li>
              <li>We do <strong>not</strong> sell your Google user data to any third party.</li>
              <li>We do <strong>not</strong> use or transfer Google user data for serving targeted advertisements or building advertising profiles.</li>
              <li>We do <strong>not</strong> allow humans to read user data unless required by applicable law or with your explicit affirmative agreement.</li>
              <li>We strictly comply with the <strong>Google APIs Terms of Service</strong> and ensure that our application and connected Google APIs are <strong>never</strong> used for AI-generated non-consensual intimate imagery (AI NCII), sexually explicit material, non-consensual media manipulation, harassment, or any harmful activities.</li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                4
              </span>
              How We Use Your Information
            </h2>
            <p>We use the collected information for the following specific purposes:</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-card p-4 space-y-1">
                <div className="flex items-center gap-2 text-foreground font-medium text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span>Authentication &amp; Access</span>
                </div>
                <p className="text-xs">To authenticate your identity, administer your team account, and prevent unauthorized account access.</p>
              </div>
              <div className="rounded-lg border border-border bg-card p-4 space-y-1">
                <div className="flex items-center gap-2 text-foreground font-medium text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span>CRM &amp; Messaging Services</span>
                </div>
                <p className="text-xs">To deliver WhatsApp broadcast campaigns, customer inbox interactions, automated flows, and AI support responses.</p>
              </div>
              <div className="rounded-lg border border-border bg-card p-4 space-y-1">
                <div className="flex items-center gap-2 text-foreground font-medium text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span>Customer Support &amp; Updates</span>
                </div>
                <p className="text-xs">To provide customer support, notify you of system updates, billing receipts, and essential security alerts.</p>
              </div>
              <div className="rounded-lg border border-border bg-card p-4 space-y-1">
                <div className="flex items-center gap-2 text-foreground font-medium text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span>Security &amp; Fraud Prevention</span>
                </div>
                <p className="text-xs">To detect and prevent fraudulent activities, enforce terms, and ensure compliance with Meta WhatsApp policies.</p>
              </div>
            </div>
          </section>

          {/* Section 5 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                5
              </span>
              Data Sharing &amp; Third-Party Services
            </h2>
            <p>
              We do <strong>not</strong> sell, rent, or trade your personal data or your customer communications to third parties. We share data only with trusted infrastructure service providers strictly required to operate the CRM platform:
            </p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li><strong>Supabase (PostgreSQL Database &amp; Auth):</strong> Cloud database hosting and secure encrypted user authentication.</li>
              <li><strong>Meta Platforms Inc. (WhatsApp Cloud API):</strong> Message transmission, webhook delivery, and WhatsApp Business API endpoints.</li>
              <li><strong>Vercel Inc.:</strong> Application hosting, frontend delivery, and edge routing.</li>
            </ul>
            <p>
              All service providers are bound by strict contractual data processing agreements requiring compliance with global data protection standards.
            </p>
          </section>

          {/* Section 6 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                6
              </span>
              Data Security &amp; Storage
            </h2>
            <p>
              We take security seriously. All network transmissions are protected using industry-standard TLS 1.3 cryptographic encryption. 
              Databases utilize Row Level Security (RLS) ensuring strict multi-tenant isolation so no organization can access another organization&apos;s data. Sensitive credentials such as Meta System User Access Tokens and OAuth secrets are encrypted at rest.
            </p>
          </section>

          {/* Section 7 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                7
              </span>
              Data Retention &amp; User Deletion Rights
            </h2>
            <p>
              We retain your account data for as long as your account remains active. You maintain full ownership and control over your personal data:
            </p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li><strong>Access &amp; Export:</strong> You may review and export your contacts and conversation data anytime through your CRM dashboard.</li>
              <li><strong>Account Deletion:</strong> You have the right to request permanent deletion of your account and all associated data. You can initiate account deletion by emailing us at <strong className="text-foreground">support@digivigee.com</strong>. Upon receiving your request, all personal records, authentication credentials, and database records will be permanently expunged within 30 days.</li>
            </ul>
          </section>

          {/* Section 8 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                8
              </span>
              Children&apos;s Privacy
            </h2>
            <p>
              Our services are intended for business and enterprise use by individuals aged 18 and older. We do not knowingly collect personal information from children under the age of 13. If you become aware that a child has provided us with personal data, please contact us immediately.
            </p>
          </section>

          {/* Section 9 */}
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                9
              </span>
              Contact Information
            </h2>
            <p>
              If you have any questions, concerns, or requests regarding this Privacy Policy or our data handling practices, please contact our Data Protection Officer at:
            </p>
            <div className="rounded-lg border border-border bg-card p-5 space-y-2">
              <p className="font-semibold text-foreground">Digivigee API Legal Team</p>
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
            <Link href="/privacy" className="text-foreground hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:underline">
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
