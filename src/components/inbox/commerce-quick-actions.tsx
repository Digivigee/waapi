"use client";

import { useEffect, useState } from "react";
import {
  CalendarClock,
  ClipboardList,
  FileText,
  Loader2,
  Package,
  ShoppingBag,
} from "lucide-react";
import { toast } from "sonner";
import { formatMoney } from "@/lib/commerce/pricing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ProductOption {
  id: string;
  name: string;
  price: number;
  currency: string;
  sku: string | null;
}

interface MetaFlowOption {
  id: string;
  meta_flow_id: string;
  name: string;
  status: string;
}

interface CommerceQuickActionsProps {
  contactId: string;
  conversationId?: string | null;
  whatsappConfigId?: string | null;
}

function defaultTaskDueLocal(): string {
  const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  dt.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function CommerceQuickActions({
  contactId,
  conversationId,
  whatsappConfigId,
}: CommerceQuickActionsProps) {
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [productOpen, setProductOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [productCaption, setProductCaption] = useState("");

  const [metaFlows, setMetaFlows] = useState<MetaFlowOption[]>([]);
  const [flowOpen, setFlowOpen] = useState(false);
  const [selectedFlowId, setSelectedFlowId] = useState("");
  const [flowBody, setFlowBody] = useState("");
  const [flowCta, setFlowCta] = useState("Open Form");

  const [orderOpen, setOrderOpen] = useState(false);
  const [itemName, setItemName] = useState("");
  const [itemQty, setItemQty] = useState("1");
  const [itemPrice, setItemPrice] = useState("0");
  const [taxRate, setTaxRate] = useState("18");

  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteType, setQuoteType] = useState<"quotation" | "invoice">("quotation");
  const [quoteItem, setQuoteItem] = useState("");
  const [quotePrice, setQuotePrice] = useState("0");

  const [taskOpen, setTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState(defaultTaskDueLocal);
  const [taskPriority, setTaskPriority] = useState<"low" | "medium" | "high">("medium");

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!productOpen) return;
    fetch("/api/commerce/products?activeOnly=true", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.products)) {
          setProducts(d.products as ProductOption[]);
          if (d.products[0]?.id) setSelectedProductId(d.products[0].id);
        }
      })
      .catch(() => {});
  }, [productOpen]);

  useEffect(() => {
    if (!flowOpen) return;
    fetch("/api/meta-flows", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.flows)) {
          setMetaFlows(d.flows as MetaFlowOption[]);
          if (d.flows[0]?.id) setSelectedFlowId(d.flows[0].id);
        }
      })
      .catch(() => {});
  }, [flowOpen]);

  async function handleSendFlow() {
    if (!conversationId || !selectedFlowId) {
      toast.error("Select a Meta Flow inside an active conversation");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/whatsapp/send-flow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversationId,
          whatsapp_config_id: whatsappConfigId ?? null,
          flow_id: selectedFlowId,
          body_text: flowBody.trim() || undefined,
          cta_text: flowCta.trim() || "Open Form",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to send Meta Flow");
        return;
      }
      toast.success("Meta Flow sent");
      setFlowBody("");
      setFlowOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendProduct() {
    if (!conversationId || !selectedProductId) {
      toast.error("Select a product inside an active conversation");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/whatsapp/send-product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversationId,
          whatsapp_config_id: whatsappConfigId ?? null,
          product_id: selectedProductId,
          caption: productCaption.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to send product");
        return;
      }
      toast.success("Product card sent");
      setProductCaption("");
      setProductOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateOrder() {
    if (!itemName.trim()) {
      toast.error("Item name is required");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/commerce/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact_id: contactId,
          conversation_id: conversationId ?? null,
          whatsapp_config_id: whatsappConfigId ?? null,
          tax_rate: Number(taxRate) || 0,
          items: [
            {
              name: itemName.trim(),
              quantity: Number(itemQty) || 1,
              unit_price: Number(itemPrice) || 0,
            },
          ],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to create order");
        return;
      }
      toast.success(`Order ${data.order.order_number} created`);
      setItemName("");
      setOrderOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendQuote() {
    if (!quoteItem.trim()) {
      toast.error("Line item is required");
      return;
    }
    setBusy(true);
    try {
      const createRes = await fetch("/api/commerce/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doc_type: quoteType,
          contact_id: contactId,
          conversation_id: conversationId ?? null,
          tax_rate: 18,
          line_items: [
            { name: quoteItem.trim(), quantity: 1, unit_price: Number(quotePrice) || 0 },
          ],
        }),
      });
      const created = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !created?.invoice?.id) {
        toast.error(created?.error || "Failed to create document");
        return;
      }
      if (conversationId) {
        const sendRes = await fetch(`/api/commerce/invoices/${created.invoice.id}/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation_id: conversationId,
            whatsapp_config_id: whatsappConfigId ?? null,
          }),
        });
        if (!sendRes.ok) {
          toast.success(`${created.invoice.doc_number} created (could not send on WhatsApp)`);
        } else {
          toast.success(`${created.invoice.doc_number} sent on WhatsApp`);
        }
      } else {
        toast.success(`${created.invoice.doc_number} created`);
      }
      setQuoteItem("");
      setQuoteOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddTask() {
    if (!taskTitle.trim()) {
      toast.error("Task title is required");
      return;
    }
    const dt = new Date(taskDue);
    if (Number.isNaN(dt.getTime())) {
      toast.error("Pick a valid due date");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact_id: contactId,
          conversation_id: conversationId ?? null,
          title: taskTitle.trim(),
          priority: taskPriority,
          due_at: dt.toISOString(),
        }),
      });
      if (!res.ok) {
        toast.error("Failed to create task");
        return;
      }
      toast.success("Follow-up task added");
      setTaskTitle("");
      setTaskOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 border-t border-border pt-4">
      <p className="px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Sales &amp; Follow-up
      </p>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => setProductOpen(true)}
          disabled={!conversationId}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40"
        >
          <Package className="size-3.5 text-primary" />
          Send Product
        </button>
        <button
          type="button"
          onClick={() => setOrderOpen(true)}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted"
        >
          <ShoppingBag className="size-3.5 text-primary" />
          Create Order
        </button>
        <button
          type="button"
          onClick={() => setQuoteOpen(true)}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted"
        >
          <FileText className="size-3.5 text-primary" />
          Send Quote
        </button>
        <button
          type="button"
          onClick={() => setTaskOpen(true)}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted"
        >
          <CalendarClock className="size-3.5 text-primary" />
          Add Task
        </button>
        <button
          type="button"
          onClick={() => setFlowOpen(true)}
          disabled={!conversationId}
          className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40"
        >
          <ClipboardList className="size-3.5 text-primary" />
          Send Meta Flow
        </button>
        <button
          type="button"
          onClick={() => {
            if (!conversationId) return;
            const rawAmt = window.prompt("Payment amount (INR):", "500");
            const amt = Number(rawAmt);
            if (!Number.isFinite(amt) || amt <= 0) return;
            const desc = window.prompt("Payment description:", "Order Payment") || "Order Payment";
            void fetch("/api/integrations/razorpay/payment-link", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                amount: amt,
                currency: "INR",
                description: desc,
                conversationId,
                whatsappConfigId: whatsappConfigId ?? null,
                sendOnWhatsApp: true,
              }),
            })
              .then(async (r) => {
                const d = await r.json().catch(() => ({}));
                if (!r.ok) {
                  toast.error(d?.error || "Razorpay not configured");
                  return;
                }
                toast.success("Payment link sent on WhatsApp");
              })
              .catch(() => toast.error("Failed to create payment link"));
          }}
          disabled={!conversationId}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40"
        >
          <FileText className="size-3.5 text-emerald-400" />
          Payment Link
        </button>
        <button
          type="button"
          onClick={() => {
            const title = window.prompt("Appointment title:", "Product Demo");
            if (!title?.trim()) return;
            const start = new Date(Date.now() + 2 * 3600_000);
            start.setMinutes(0, 0, 0);
            const end = new Date(start.getTime() + 30 * 60_000);
            void fetch("/api/appointments", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                title: title.trim(),
                contact_id: contactId,
                conversation_id: conversationId ?? null,
                whatsapp_config_id: whatsappConfigId ?? null,
                start_at: start.toISOString(),
                end_at: end.toISOString(),
              }),
            })
              .then(async (r) => {
                const d = await r.json().catch(() => ({}));
                if (!r.ok) {
                  toast.error(d?.error || "Failed to book appointment");
                  return;
                }
                toast.success("Appointment booked");
              })
              .catch(() => toast.error("Failed to book appointment"));
          }}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted"
        >
          <CalendarClock className="size-3.5 text-blue-400" />
          Book Appt
        </button>
        <button
          type="button"
          onClick={() => {
            if (!conversationId) return;
            void fetch("/api/integrations/google-reviews/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                conversationId,
                whatsappConfigId: whatsappConfigId ?? null,
              }),
            })
              .then(async (r) => {
                const d = await r.json().catch(() => ({}));
                if (!r.ok) {
                  toast.error(d?.error || "Google Review link not configured");
                  return;
                }
                toast.success("Google Review request sent");
              })
              .catch(() => toast.error("Failed to send review request"));
          }}
          disabled={!conversationId}
          className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-40"
        >
          <Package className="size-3.5 text-amber-400" />
          Request Google Review
        </button>
      </div>

      {/* Send Meta Flow Dialog */}
      <Dialog open={flowOpen} onOpenChange={setFlowOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Send Meta WhatsApp Flow</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {metaFlows.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No synced Meta Flows found. Open the Meta Flows page and click &ldquo;Sync from Meta&rdquo; first.
              </p>
            ) : (
              <>
                <div className="grid gap-1.5">
                  <Label>Flow</Label>
                  <select
                    value={selectedFlowId}
                    onChange={(e) => setSelectedFlowId(e.target.value)}
                    className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
                  >
                    {metaFlows.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label>Message Body</Label>
                  <Input
                    value={flowBody}
                    onChange={(e) => setFlowBody(e.target.value)}
                    placeholder="Please fill out this quick form."
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label>CTA Button Text</Label>
                  <Input
                    value={flowCta}
                    onChange={(e) => setFlowCta(e.target.value)}
                    placeholder="Open Form"
                    maxLength={20}
                  />
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFlowOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSendFlow()} disabled={busy || metaFlows.length === 0}>
              {busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Send Flow
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send Product Dialog */}
      <Dialog open={productOpen} onOpenChange={setProductOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Send Product Card</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {products.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No active products found. Add one in the Catalog page first.
              </p>
            ) : (
              <>
                <div className="grid gap-1.5">
                  <Label>Product</Label>
                  <select
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {formatMoney(p.price, p.currency)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label>Optional Caption</Label>
                  <Input
                    value={productCaption}
                    onChange={(e) => setProductCaption(e.target.value)}
                    placeholder="Check out this item!"
                  />
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProductOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSendProduct()} disabled={busy || products.length === 0}>
              {busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Order Dialog */}
      <Dialog open={orderOpen} onOpenChange={setOrderOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Quick Create Order</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label>Item Name *</Label>
              <Input value={itemName} onChange={(e) => setItemName(e.target.value)} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="grid gap-1">
                <Label className="text-xs">Qty</Label>
                <Input type="number" min={1} value={itemQty} onChange={(e) => setItemQty(e.target.value)} />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Price</Label>
                <Input type="number" min={0} value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">GST %</Label>
                <Input type="number" min={0} max={100} value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOrderOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleCreateOrder()} disabled={busy}>
              {busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Create Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Quote / Invoice Dialog */}
      <Dialog open={quoteOpen} onOpenChange={setQuoteOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Send Quotation / Invoice</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label>Document Type</Label>
              <select
                value={quoteType}
                onChange={(e) => setQuoteType(e.target.value === "invoice" ? "invoice" : "quotation")}
                className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
              >
                <option value="quotation">Quotation (QTN)</option>
                <option value="invoice">Invoice (INV)</option>
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label>Item / Service *</Label>
              <Input value={quoteItem} onChange={(e) => setQuoteItem(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Amount (before 18% GST)</Label>
              <Input type="number" min={0} value={quotePrice} onChange={(e) => setQuotePrice(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setQuoteOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSendQuote()} disabled={busy}>
              {busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Create &amp; Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Follow-up Task Dialog */}
      <Dialog open={taskOpen} onOpenChange={setTaskOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Follow-Up Task</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label>Title *</Label>
              <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Follow up on payment" />
            </div>
            <div className="grid gap-1.5">
              <Label>Due At</Label>
              <Input type="datetime-local" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Priority</Label>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as "low" | "medium" | "high")}
                className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTaskOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleAddTask()} disabled={busy}>
              {busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Add Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
