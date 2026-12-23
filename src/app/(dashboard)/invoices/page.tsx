"use client";

import { InvoicesPanel } from "@/components/commerce/invoices-panel";

export default function InvoicesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Invoices &amp; Quotations
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Build GST-ready quotations and invoices, download printable PDFs, and send directly on WhatsApp.
        </p>
      </div>
      <InvoicesPanel />
    </div>
  );
}
