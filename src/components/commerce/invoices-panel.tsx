"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileText,
  Loader2,
  Plus,
  Printer,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  calculatePricingTotals,
  formatMoney,
  type ComputedLineItem,
  type LineItemInput,
} from "@/lib/commerce/pricing";
import { useCan } from "@/hooks/use-can";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface InvoiceRecord {
  id: string;
  order_id: string | null;
  contact_id: string | null;
  conversation_id: string | null;
  doc_type: "quotation" | "invoice";
  doc_number: string;
  issue_date: string;
  due_date: string | null;
  gstin_business: string | null;
  gstin_customer: string | null;
  business_name: string | null;
  business_address: string | null;
  line_items: ComputedLineItem[];
  currency: string;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  terms: string | null;
  status: "draft" | "sent" | "accepted" | "paid" | "cancelled";
  contact?: { id: string; name?: string | null; phone?: string | null } | null;
}

export interface InvoicePrefill {
  doc_type?: "quotation" | "invoice";
  order_id?: string | null;
  contact_id?: string | null;
  conversation_id?: string | null;
  line_items?: LineItemInput[];
  tax_rate?: number;
  discount_amount?: number;
  currency?: string;
}

const STATUS_STYLE: Record<InvoiceRecord["status"], string> = {
  draft: "border-border bg-muted text-muted-foreground",
  sent: "border-blue-500/30 bg-blue-500/10 text-blue-400",
  accepted: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  paid: "border-primary/30 bg-primary/15 text-primary",
  cancelled: "border-red-500/30 bg-red-500/10 text-red-400",
};

interface InvoicesPanelProps {
  prefill?: InvoicePrefill | null;
  onPrefillConsumed?: () => void;
}

export function InvoicesPanel({ prefill, onPrefillConsumed }: InvoicesPanelProps) {
  const canEdit = useCan("send-messages");
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<"all" | "quotation" | "invoice">("all");
  const [builderOpen, setBuilderOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const [docType, setDocType] = useState<"quotation" | "invoice">("quotation");
  const [orderId, setOrderId] = useState<string | null>(null);
  const [contactId, setContactId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState("Digivigee API");
  const [businessAddress, setBusinessAddress] = useState("");
  const [gstinBusiness, setGstinBusiness] = useState("");
  const [gstinCustomer, setGstinCustomer] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [taxRate, setTaxRate] = useState(18);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [terms, setTerms] = useState("Payment due within 7 days of invoice date.");
  const [lineItems, setLineItems] = useState<LineItemInput[]>([
    { name: "", sku: "", quantity: 1, unit_price: 0 },
  ]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = typeFilter === "all" ? "" : `?docType=${typeFilter}`;
      const res = await fetch(`/api/commerce/invoices${qs}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.invoices)) {
        setInvoices(data.invoices as InvoiceRecord[]);
      }
    } finally {
      setLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!prefill) return;
    setDocType(prefill.doc_type ?? "invoice");
    setOrderId(prefill.order_id ?? null);
    setContactId(prefill.contact_id ?? null);
    setConversationId(prefill.conversation_id ?? null);
    setCurrency(prefill.currency ?? "INR");
    setTaxRate(prefill.tax_rate ?? 18);
    setDiscountAmount(prefill.discount_amount ?? 0);
    setLineItems(
      prefill.line_items && prefill.line_items.length > 0
        ? prefill.line_items
        : [{ name: "", sku: "", quantity: 1, unit_price: 0 }],
    );
    setBuilderOpen(true);
    onPrefillConsumed?.();
  }, [prefill, onPrefillConsumed]);

  const totals = useMemo(
    () =>
      calculatePricingTotals({
        items: lineItems,
        taxRate,
        discountAmount,
      }),
    [lineItems, taxRate, discountAmount],
  );

  function resetBuilder(nextType: "quotation" | "invoice") {
    setDocType(nextType);
    setOrderId(null);
    setContactId(null);
    setConversationId(null);
    setDueDate("");
    setGstinCustomer("");
    setTaxRate(18);
    setDiscountAmount(0);
    setLineItems([{ name: "", sku: "", quantity: 1, unit_price: 0 }]);
    setBuilderOpen(true);
  }

  async function handleSave() {
    const cleanItems = lineItems.filter((i) => i.name.trim());
    if (cleanItems.length === 0) {
      toast.error("Add at least one line item with a name");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/commerce/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doc_type: docType,
          order_id: orderId,
          contact_id: contactId,
          conversation_id: conversationId,
          business_name: businessName,
          business_address: businessAddress,
          gstin_business: gstinBusiness,
          gstin_customer: gstinCustomer,
          due_date: dueDate || null,
          currency,
          tax_rate: taxRate,
          discount_amount: discountAmount,
          terms,
          line_items: cleanItems,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to save document");
        return;
      }
      toast.success(`${docType === "invoice" ? "Invoice" : "Quotation"} ${data.invoice.doc_number} created`);
      setBuilderOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function handleSendWhatsApp(inv: InvoiceRecord) {
    setSendingId(inv.id);
    try {
      const res = await fetch(`/api/commerce/invoices/${inv.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: inv.conversation_id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Could not send on WhatsApp");
        return;
      }
      toast.success(`${inv.doc_number} sent on WhatsApp`);
      await load();
    } finally {
      setSendingId(null);
    }
  }

  async function handleMarkStatus(inv: InvoiceRecord, status: InvoiceRecord["status"]) {
    const res = await fetch(`/api/commerce/invoices/${inv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast.success(`Marked as ${status}`);
      await load();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {(["all", "quotation", "invoice"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                typeFilter === t
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {t === "all" ? "All Docs" : `${t}s`}
            </button>
          ))}
        </div>

        {canEdit && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => resetBuilder("quotation")}>
              <Plus className="mr-1.5 size-3.5" />
              New Quotation
            </Button>
            <Button size="sm" onClick={() => resetBuilder("invoice")}>
              <Plus className="mr-1.5 size-3.5" />
              New Invoice
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <FileText className="mx-auto size-8 text-muted-foreground/60" />
          <p className="mt-2 text-sm font-medium text-foreground">No quotations or invoices yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Create one from scratch or convert any order into a GST-ready invoice.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Doc #</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Issue Date</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">
                    {inv.doc_number}
                  </td>
                  <td className="px-4 py-3 capitalize text-xs text-muted-foreground">
                    {inv.doc_type}
                  </td>
                  <td className="px-4 py-3 text-xs text-foreground">
                    {inv.contact?.name || inv.contact?.phone || "—"}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{inv.issue_date}</td>
                  <td className="px-4 py-3 font-medium text-foreground">
                    {formatMoney(inv.total_amount, inv.currency)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="outline" className={`capitalize text-[10px] ${STATUS_STYLE[inv.status]}`}>
                      {inv.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <a
                        href={`/api/commerce/invoices/${inv.id}/pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-xs text-foreground hover:bg-muted"
                        title="Download / Print PDF"
                      >
                        <Printer className="size-3" />
                        PDF
                      </a>
                      {canEdit && inv.status !== "paid" && inv.doc_type === "invoice" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => void handleMarkStatus(inv, "paid")}
                        >
                          Mark Paid
                        </Button>
                      )}
                      {canEdit && (inv.conversation_id || inv.contact_id) && (
                        <Button
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={sendingId === inv.id}
                          onClick={() => void handleSendWhatsApp(inv)}
                        >
                          {sendingId === inv.id ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Send className="mr-1 size-3" />
                          )}
                          WhatsApp
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Builder Modal */}
      <Dialog open={builderOpen} onOpenChange={setBuilderOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              New {docType === "invoice" ? "Tax Invoice" : "Quotation"}
            </DialogTitle>
            <DialogDescription>
              Automatic sequential numbering with live GST/tax and discount calculation.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label>Document Type</Label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value === "invoice" ? "invoice" : "quotation")}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
                >
                  <option value="quotation">Quotation (QTN)</option>
                  <option value="invoice">Invoice (INV)</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Currency</Label>
                <Input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
              </div>
              <div className="grid gap-1.5">
                <Label>Due Date</Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Business Name</Label>
                <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Business GSTIN</Label>
                <Input
                  value={gstinBusiness}
                  onChange={(e) => setGstinBusiness(e.target.value.toUpperCase())}
                  placeholder="22AAAAA0000A1Z5"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Business Address</Label>
                <Input value={businessAddress} onChange={(e) => setBusinessAddress(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Customer GSTIN (optional)</Label>
                <Input
                  value={gstinCustomer}
                  onChange={(e) => setGstinCustomer(e.target.value.toUpperCase())}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">
                  Line Items
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() =>
                    setLineItems((prev) => [...prev, { name: "", sku: "", quantity: 1, unit_price: 0 }])
                  }
                >
                  <Plus className="mr-1 size-3" /> Add Row
                </Button>
              </div>
              {lineItems.map((item, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_72px_96px_32px] items-center gap-2">
                  <Input
                    placeholder="Item name"
                    value={item.name}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                      )
                    }
                  />
                  <Input
                    type="number"
                    min={0.01}
                    step="any"
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, quantity: Number(e.target.value) || 0 } : row,
                        ),
                      )
                    }
                  />
                  <Input
                    type="number"
                    min={0}
                    step="any"
                    placeholder="Price"
                    value={item.unit_price}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, unit_price: Number(e.target.value) || 0 } : row,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setLineItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                    }
                    className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>GST / Tax Rate (%)</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Discount Amount</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)}
                />
              </div>
            </div>

            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <div className="flex justify-between py-0.5 text-muted-foreground">
                <span>Subtotal</span>
                <span>{formatMoney(totals.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between py-0.5 text-muted-foreground">
                <span>Discount</span>
                <span>-{formatMoney(totals.discount_amount, currency)}</span>
              </div>
              <div className="flex justify-between py-0.5 text-muted-foreground">
                <span>GST / Tax ({totals.tax_rate}%)</span>
                <span>{formatMoney(totals.tax_amount, currency)}</span>
              </div>
              <div className="mt-1 flex justify-between border-t border-border pt-1.5 text-sm font-bold text-foreground">
                <span>Total</span>
                <span>{formatMoney(totals.total_amount, currency)}</span>
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label>Terms &amp; Conditions</Label>
              <Textarea rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setBuilderOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Create {docType === "invoice" ? "Invoice" : "Quotation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
