"use client";

import { useCallback, useEffect, useState } from "react";
import {
  FileText,
  Loader2,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  ORDER_STATUSES,
  formatMoney,
  type OrderStatus,
} from "@/lib/commerce/pricing";
import { useCan } from "@/hooks/use-can";
import {
  InvoicesPanel,
  type InvoicePrefill,
} from "@/components/commerce/invoices-panel";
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

interface OrderItemRecord {
  id: string;
  product_id: string | null;
  name: string;
  sku: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface OrderRecord {
  id: string;
  order_number: string;
  whatsapp_config_id: string | null;
  contact_id: string | null;
  conversation_id: string | null;
  status: OrderStatus;
  currency: string;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  notes: string | null;
  shipping_address: string | null;
  created_at: string;
  contact?: { id: string; name?: string | null; phone?: string | null } | null;
  items?: OrderItemRecord[];
}

const ORDER_BADGE: Record<OrderStatus, string> = {
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-400",
  confirmed: "border-blue-500/30 bg-blue-500/10 text-blue-400",
  packed: "border-indigo-500/30 bg-indigo-500/10 text-indigo-400",
  shipped: "border-cyan-500/30 bg-cyan-500/10 text-cyan-400",
  delivered: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  cancelled: "border-red-500/30 bg-red-500/10 text-red-400",
};

export default function OrdersPage() {
  const canEdit = useCan("send-messages");
  const [section, setSection] = useState<"orders" | "invoices">("orders");
  const [invoicePrefill, setInvoicePrefill] = useState<InvoicePrefill | null>(null);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");

  const [selected, setSelected] = useState<OrderRecord | null>(null);
  const [nextStatus, setNextStatus] = useState<OrderStatus>("pending");
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newItems, setNewItems] = useState([{ name: "", quantity: 1, unit_price: 0 }]);
  const [newTaxRate, setNewTaxRate] = useState(18);
  const [newDiscount, setNewDiscount] = useState(0);
  const [newAddress, setNewAddress] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter === "all" ? "" : `?status=${statusFilter}`;
      const res = await fetch(`/api/commerce/orders${qs}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.orders)) {
        setOrders(data.orders as OrderRecord[]);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function openOrder(o: OrderRecord) {
    setSelected(o);
    setNextStatus(o.status);
    setNotifyCustomer(Boolean(o.conversation_id));
  }

  async function handleUpdateStatus() {
    if (!selected) return;
    setUpdatingStatus(true);
    try {
      const res = await fetch(`/api/commerce/orders/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, notifyCustomer }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to update order");
        return;
      }
      toast.success(
        data?.notified
          ? `Order ${selected.order_number} updated & customer notified on WhatsApp`
          : `Order ${selected.order_number} updated to ${nextStatus}`,
      );
      setSelected(data.order as OrderRecord);
      await load();
    } finally {
      setUpdatingStatus(false);
    }
  }

  function convertToInvoice(order: OrderRecord) {
    setInvoicePrefill({
      doc_type: "invoice",
      order_id: order.id,
      contact_id: order.contact_id,
      conversation_id: order.conversation_id,
      currency: order.currency,
      tax_rate: Number(order.tax_rate) || 18,
      discount_amount: Number(order.discount_amount) || 0,
      line_items: (order.items ?? []).map((item) => ({
        product_id: item.product_id,
        name: item.name,
        sku: item.sku,
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price),
      })),
    });
    setSelected(null);
    setSection("invoices");
  }

  async function handleCreateOrder() {
    const clean = newItems.filter((i) => i.name.trim());
    if (clean.length === 0) {
      toast.error("Add at least one item");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/commerce/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: clean,
          tax_rate: newTaxRate,
          discount_amount: newDiscount,
          shipping_address: newAddress.trim() || null,
          notes: newNotes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to create order");
        return;
      }
      toast.success(`Order ${data.order.order_number} created`);
      setCreateOpen(false);
      setNewItems([{ name: "", quantity: 1, unit_price: 0 }]);
      setNewAddress("");
      setNewNotes("");
      await load();
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Orders &amp; Invoices
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage WhatsApp &amp; manual orders, send status updates, and generate GST quotations/invoices.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => setSection("orders")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                section === "orders"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <ShoppingBag className="size-3.5" />
              Orders
            </button>
            <button
              type="button"
              onClick={() => setSection("invoices")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                section === "invoices"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <FileText className="size-3.5" />
              Invoices &amp; Quotes
            </button>
          </div>
          {section === "orders" && canEdit && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 size-4" />
              New Order
            </Button>
          )}
        </div>
      </div>

      {section === "invoices" ? (
        <InvoicesPanel
          prefill={invoicePrefill}
          onPrefillConsumed={() => setInvoicePrefill(null)}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(["all", ...ORDER_STATUSES] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  statusFilter === st
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center">
              <ShoppingBag className="mx-auto size-8 text-muted-foreground/60" />
              <p className="mt-2 text-sm font-medium text-foreground">No orders found</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Inbound WhatsApp orders and manually created orders appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Order #</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Items</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {orders.map((o) => (
                    <tr key={o.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">
                        {o.order_number}
                      </td>
                      <td className="px-4 py-3 text-xs text-foreground">
                        {o.contact?.name || o.contact?.phone || "Walk-in"}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {o.items?.length ?? 0} item{(o.items?.length ?? 0) === 1 ? "" : "s"}
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">
                        {formatMoney(o.total_amount, o.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className={`capitalize text-[10px] ${ORDER_BADGE[o.status]}`}>
                          {o.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {format(new Date(o.created_at), "MMM d, HH:mm")}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => openOrder(o)}>
                            Manage
                          </Button>
                          {canEdit && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => convertToInvoice(o)}
                            >
                              Convert to Invoice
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
        </div>
      )}

      {/* Order Detail Drawer / Modal */}
      <Dialog open={Boolean(selected)} onOpenChange={(v) => !v && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between gap-2">
                  <span className="font-mono">{selected.order_number}</span>
                  <Badge variant="outline" className={`capitalize text-xs ${ORDER_BADGE[selected.status]}`}>
                    {selected.status}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  {selected.contact?.name || selected.contact?.phone || "Customer order"} ·{" "}
                  {format(new Date(selected.created_at), "MMM d, yyyy HH:mm")}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="divide-y divide-border rounded-lg border border-border">
                  {(selected.items ?? []).map((item) => (
                    <div key={item.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div>
                        <p className="font-medium text-foreground">{item.name}</p>
                        <p className="text-muted-foreground">
                          Qty {item.quantity} × {formatMoney(item.unit_price, selected.currency)}
                        </p>
                      </div>
                      <span className="font-semibold text-foreground">
                        {formatMoney(item.line_total, selected.currency)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Subtotal</span>
                    <span>{formatMoney(selected.subtotal, selected.currency)}</span>
                  </div>
                  {Number(selected.discount_amount) > 0 && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>Discount</span>
                      <span>-{formatMoney(selected.discount_amount, selected.currency)}</span>
                    </div>
                  )}
                  {Number(selected.tax_rate) > 0 && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>Tax ({selected.tax_rate}%)</span>
                      <span>{formatMoney(selected.tax_amount, selected.currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-border pt-1 text-sm font-bold text-foreground">
                    <span>Total</span>
                    <span>{formatMoney(selected.total_amount, selected.currency)}</span>
                  </div>
                </div>

                {selected.shipping_address && (
                  <p className="text-xs text-muted-foreground">
                    <strong className="text-foreground">Shipping:</strong> {selected.shipping_address}
                  </p>
                )}

                {canEdit && (
                  <div className="space-y-3 border-t border-border pt-3">
                    <div className="grid gap-1.5">
                      <Label>Update Status</Label>
                      <select
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                        className="h-9 rounded-md border border-border bg-background px-2.5 text-sm capitalize"
                      >
                        {ORDER_STATUSES.map((st) => (
                          <option key={st} value={st} className="capitalize">
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    {selected.conversation_id && (
                      <label className="flex items-center gap-2 text-xs text-foreground">
                        <input
                          type="checkbox"
                          checked={notifyCustomer}
                          onChange={(e) => setNotifyCustomer(e.target.checked)}
                          className="rounded border-border"
                        />
                        Notify customer on WhatsApp about this status update
                      </label>
                    )}
                  </div>
                )}
              </div>

              <DialogFooter className="flex-wrap gap-2">
                {canEdit && (
                  <Button variant="outline" onClick={() => convertToInvoice(selected)}>
                    <FileText className="mr-1.5 size-4" />
                    Convert to Invoice
                  </Button>
                )}
                {canEdit && (
                  <Button onClick={() => void handleUpdateStatus()} disabled={updatingStatus}>
                    {updatingStatus ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
                    Save Status
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* New Order Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Order</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {newItems.map((item, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_70px_90px_32px] gap-2">
                <Input
                  placeholder="Product / Item name"
                  value={item.name}
                  onChange={(e) =>
                    setNewItems((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                    )
                  }
                />
                <Input
                  type="number"
                  min={1}
                  value={item.quantity}
                  onChange={(e) =>
                    setNewItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, quantity: Number(e.target.value) || 1 } : row,
                      ),
                    )
                  }
                />
                <Input
                  type="number"
                  min={0}
                  value={item.unit_price}
                  onChange={(e) =>
                    setNewItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, unit_price: Number(e.target.value) || 0 } : row,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  onClick={() =>
                    setNewItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                  }
                  className="rounded p-1.5 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-xs"
              onClick={() => setNewItems((prev) => [...prev, { name: "", quantity: 1, unit_price: 0 }])}
            >
              <Plus className="mr-1 size-3" /> Add Item
            </Button>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Tax / GST (%)</Label>
                <Input type="number" value={newTaxRate} onChange={(e) => setNewTaxRate(Number(e.target.value) || 0)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Discount</Label>
                <Input type="number" value={newDiscount} onChange={(e) => setNewDiscount(Number(e.target.value) || 0)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Shipping Address</Label>
              <Input value={newAddress} onChange={(e) => setNewAddress(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Notes</Label>
              <Textarea rows={2} value={newNotes} onChange={(e) => setNewNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleCreateOrder()} disabled={creating}>
              {creating ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Create Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
