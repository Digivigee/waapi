"use client";

import { useEffect, useState } from "react";
import {
  CreditCard,
  CheckCircle2,
  Users,
  PhoneCall,
  Radio,
  Sparkles,
  Calendar,
  RefreshCw,
  Bot,
  Contact,
  FileText,
  Printer,
  Plus,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { AccountSubscriptionUsage } from "@/lib/subscription/types";
import type { AccountQuotasSnapshot } from "@/lib/subscription/quotas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UpgradeModal } from "./upgrade-modal";

interface SubInvoiceRow {
  id: string;
  invoice_number: string;
  plan_name: string;
  billing_cycle: string | null;
  issue_date: string;
  subtotal: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  currency: string;
  status: string;
}

export function SubscriptionPanel() {
  const [usage, setUsage] = useState<AccountSubscriptionUsage | null>(null);
  const [quotas, setQuotas] = useState<AccountQuotasSnapshot | null>(null);
  const [invoices, setInvoices] = useState<SubInvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUpgradeOpen, setIsUpgradeOpen] = useState(false);

  // Billing GST profile
  const [billingName, setBillingName] = useState("");
  const [billingGstin, setBillingGstin] = useState("");
  const [billingState, setBillingState] = useState("Gujarat");
  const [savingGst, setSavingGst] = useState(false);
  const [creatingInv, setCreatingInv] = useState(false);

  const fetchUsage = async () => {
    setLoading(true);
    try {
      const [subRes, quotaRes, invRes, brandRes] = await Promise.all([
        fetch("/api/subscription", { cache: "no-store" }),
        fetch("/api/subscription/usage", { cache: "no-store" }),
        fetch("/api/subscription/invoices", { cache: "no-store" }),
        fetch("/api/settings/branding", { cache: "no-store" }),
      ]);
      if (subRes.ok) {
        setUsage(await subRes.json());
      }
      if (quotaRes.ok) {
        setQuotas(await quotaRes.json());
      }
      if (invRes.ok) {
        const d = await invRes.json();
        setInvoices((d.invoices ?? []) as SubInvoiceRow[]);
      }
      if (brandRes.ok) {
        const b = (await brandRes.json())?.branding;
        if (b) {
          setBillingName(b.billing_legal_name ?? "");
          setBillingGstin(b.billing_gstin ?? "");
          setBillingState(b.billing_state ?? "Gujarat");
        }
      }
    } catch (err) {
      console.error("Failed to load subscription usage:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchUsage();
  }, []);

  async function handleSaveGstDetails() {
    setSavingGst(true);
    try {
      const curRes = await fetch("/api/settings/branding", { cache: "no-store" });
      const cur = curRes.ok ? (await curRes.json())?.branding ?? {} : {};
      const res = await fetch("/api/settings/branding", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...cur,
          billing_legal_name: billingName.trim() || null,
          billing_gstin: billingGstin.trim().toUpperCase() || null,
          billing_state: billingState.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to save GST billing details");
        return;
      }
      toast.success("GST billing details saved");
    } finally {
      setSavingGst(false);
    }
  }

  async function handleGenerateGstInvoice() {
    setCreatingInv(true);
    try {
      const amount = Number(
        usage?.billingCycle === "yearly"
          ? usage?.priceYearly || 9990
          : usage?.priceMonthly || 999,
      );
      const res = await fetch("/api/subscription/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_name: usage?.planName || "Starter Plan",
          billing_cycle: usage?.billingCycle || "monthly",
          subtotal: amount,
          gst_rate: 18,
          customer_legal_name: billingName.trim() || undefined,
          customer_gstin: billingGstin.trim().toUpperCase() || undefined,
          customer_state: billingState.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to generate GST invoice");
        return;
      }
      toast.success(`Invoice ${data.invoice?.invoice_number} generated`);
      await fetchUsage();
    } finally {
      setCreatingInv(false);
    }
  }

  if (loading && !usage) {
    return (
      <div className="flex h-64 items-center justify-center">
        <RefreshCw className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const quotaCards = quotas
    ? [
        { label: "WhatsApp Numbers", icon: PhoneCall, color: "text-primary", bar: "bg-primary", data: quotas.quotas.whatsappNumbers },
        { label: "Contacts", icon: Contact, color: "text-emerald-500", bar: "bg-emerald-500", data: quotas.quotas.contacts },
        { label: "Monthly Broadcasts", icon: Radio, color: "text-purple-500", bar: "bg-purple-500", data: quotas.quotas.monthlyBroadcasts },
        { label: "Monthly AI Calls", icon: Bot, color: "text-amber-500", bar: "bg-amber-500", data: quotas.quotas.monthlyAiCalls },
        { label: "Team Members", icon: Users, color: "text-blue-500", bar: "bg-blue-500", data: quotas.quotas.teamMembers },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Current Plan Card */}
      <div className="bg-gradient-to-br from-primary/[0.08] via-card to-primary/[0.03] border border-primary/20 rounded-3xl p-6 sm:p-8 shadow-sm relative overflow-hidden dark:from-primary/[0.12] dark:via-card dark:to-primary/[0.04] dark:border-primary/20 dark:shadow-xl">
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-primary/15 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="text-xs uppercase font-bold tracking-wider px-3 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/25">
                Current Plan
              </span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground dark:text-slate-400">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                Active Subscription
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground dark:text-white tracking-tight">
              {usage?.planName || quotas?.planName || "Starter Plan"}
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground dark:text-slate-400 max-w-lg">
              {usage?.planDescription || "Essential WhatsApp CRM features."}
            </p>
            {usage?.currentPeriodEnd && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground dark:text-slate-400 pt-1">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground/70 dark:text-slate-500" />
                <span>Renews on {new Date(usage.currentPeriodEnd).toLocaleDateString()}</span>
                <span>•</span>
                <span className="capitalize">{usage.billingCycle} Billing</span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:items-end gap-3 shrink-0">
            <div className="text-left sm:text-right">
              <div className="text-2xl sm:text-3xl font-black text-foreground dark:text-white">
                ₹{Number(usage?.billingCycle === "yearly" ? usage?.priceYearly : usage?.priceMonthly || 999).toLocaleString()}
              </div>
              <span className="text-xs text-muted-foreground dark:text-slate-400">
                /{usage?.billingCycle === "yearly" ? "year" : "month"}
              </span>
            </div>
            <button
              onClick={() => setIsUpgradeOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover text-primary-foreground shadow-md shadow-primary/20 transition active:scale-[0.98]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Upgrade Plan
            </button>
          </div>
        </div>
      </div>

      {/* Live Usage & Quotas */}
      <div className="bg-card border border-border rounded-2xl p-6 shadow-sm space-y-5">
        <div>
          <h3 className="text-base font-bold text-foreground">Usage &amp; Quotas</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time consumption against your active tier limits. NULL limits are Unlimited.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {quotaCards.map(({ label, icon: Icon, color, bar, data }) => (
            <div key={label} className="space-y-2 p-4 rounded-xl bg-muted/40 border border-border">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <Icon className={`h-3.5 w-3.5 ${color}`} />
                  {label}
                </span>
                {data.unlimited ? (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                    Unlimited
                  </span>
                ) : (
                  <span className="text-muted-foreground font-mono">
                    {data.used.toLocaleString()} / {data.limit?.toLocaleString()}
                  </span>
                )}
              </div>
              <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                <div
                  className={`${bar} h-full rounded-full transition-all duration-500`}
                  style={{ width: data.unlimited ? "8%" : `${data.percentUsed}%` }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {data.unlimited
                  ? `${data.used.toLocaleString()} used · No cap applied`
                  : `${data.remaining?.toLocaleString() ?? 0} remaining`}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Billing Invoices & GST Details */}
      <div className="bg-card border border-border rounded-2xl p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
              <FileText className="h-4 w-4 text-primary" />
              Billing Invoices &amp; GST Details
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              SAC 998314 GST-compliant tax invoices with automatic CGST+SGST (intra-state) vs IGST (inter-state).
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => void handleGenerateGstInvoice()} disabled={creatingInv}>
            {creatingInv ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Generate Tax Invoice
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl bg-muted/30 border border-border p-4">
          <div className="grid gap-1">
            <Label className="text-xs">Legal Business Name</Label>
            <Input value={billingName} onChange={(e) => setBillingName(e.target.value)} placeholder="Acme Pvt Ltd" />
          </div>
          <div className="grid gap-1">
            <Label className="text-xs">Customer GSTIN</Label>
            <Input value={billingGstin} onChange={(e) => setBillingGstin(e.target.value.toUpperCase())} placeholder="24ABCDE1234F1Z5" />
          </div>
          <div className="grid gap-1">
            <Label className="text-xs">State / Place of Supply</Label>
            <div className="flex gap-2">
              <Input value={billingState} onChange={(e) => setBillingState(e.target.value)} placeholder="Gujarat" />
              <Button size="sm" onClick={() => void handleSaveGstDetails()} disabled={savingGst}>
                {savingGst ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
              </Button>
            </div>
          </div>
        </div>

        {invoices.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No subscription tax invoices issued yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Invoice #</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Plan</th>
                  <th className="px-3 py-2">Tax</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invoices.map((inv) => {
                  const tax =
                    Number(inv.cgst_amount) + Number(inv.sgst_amount) + Number(inv.igst_amount);
                  return (
                    <tr key={inv.id}>
                      <td className="px-3 py-2 font-mono font-medium text-foreground">{inv.invoice_number}</td>
                      <td className="px-3 py-2 text-muted-foreground">{inv.issue_date}</td>
                      <td className="px-3 py-2 text-foreground">{inv.plan_name}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {Number(inv.igst_amount) > 0
                          ? `IGST ₹${Number(inv.igst_amount).toFixed(2)}`
                          : `CGST+SGST ₹${tax.toFixed(2)}`}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-foreground">
                        ₹{Number(inv.total_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <a
                          href={`/api/subscription/invoices/${inv.id}/pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print / PDF
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upgrade Modal */}
      <UpgradeModal
        currentPlanId={usage?.planId || "starter"}
        isOpen={isUpgradeOpen}
        onClose={() => setIsUpgradeOpen(false)}
        onSuccess={fetchUsage}
      />
    </div>
  );
}
