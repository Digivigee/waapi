"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Package, Plus, RefreshCw, Search, Trash2, Edit2 } from "lucide-react";
import { toast } from "sonner";
import { formatMoney } from "@/lib/commerce/pricing";
import { useCan } from "@/hooks/use-can";
import type { WhatsAppConfigSummary } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface CatalogProduct {
  id: string;
  whatsapp_config_id: string | null;
  meta_catalog_id: string | null;
  retailer_id: string | null;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  image_url: string | null;
  category: string | null;
  sku: string | null;
  stock_qty: number | null;
  is_active: boolean;
}

export default function CatalogPage() {
  const canEdit = useCan("send-messages");
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [configs, setConfigs] = useState<WhatsAppConfigSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogProduct | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("0");
  const [currency, setCurrency] = useState("INR");
  const [sku, setSku] = useState("");
  const [category, setCategory] = useState("");
  const [stockQty, setStockQty] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [metaCatalogId, setMetaCatalogId] = useState("");
  const [retailerId, setRetailerId] = useState("");
  const [isActive, setIsActive] = useState(true);

  const [syncOpen, setSyncOpen] = useState(false);
  const [syncConfigId, setSyncConfigId] = useState("");
  const [syncCatalogId, setSyncCatalogId] = useState("");
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const res = await fetch(`/api/commerce/products${qs}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.products)) {
        setProducts(data.products as CatalogProduct[]);
      }
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    fetch("/api/whatsapp/config?limit=200", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.configs)) {
          setConfigs(d.configs as WhatsAppConfigSummary[]);
          if (d.configs[0]?.id) setSyncConfigId(d.configs[0].id);
        }
      })
      .catch(() => {});
  }, []);

  function openNew() {
    setEditing(null);
    setName("");
    setDescription("");
    setPrice("0");
    setCurrency("INR");
    setSku("");
    setCategory("");
    setStockQty("");
    setImageUrl("");
    setMetaCatalogId("");
    setRetailerId("");
    setIsActive(true);
    setModalOpen(true);
  }

  function openEdit(p: CatalogProduct) {
    setEditing(p);
    setName(p.name);
    setDescription(p.description ?? "");
    setPrice(String(p.price));
    setCurrency(p.currency || "INR");
    setSku(p.sku ?? "");
    setCategory(p.category ?? "");
    setStockQty(p.stock_qty !== null ? String(p.stock_qty) : "");
    setImageUrl(p.image_url ?? "");
    setMetaCatalogId(p.meta_catalog_id ?? "");
    setRetailerId(p.retailer_id ?? "");
    setIsActive(p.is_active);
    setModalOpen(true);
  }

  async function handleSave() {
    if (!name.trim()) {
      toast.error("Product name is required");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        price: Number(price) || 0,
        currency: currency.trim().toUpperCase() || "INR",
        sku: sku.trim() || null,
        category: category.trim() || null,
        stock_qty: stockQty === "" ? null : Number.parseInt(stockQty, 10),
        image_url: imageUrl.trim() || null,
        meta_catalog_id: metaCatalogId.trim() || null,
        retailer_id: retailerId.trim() || null,
        is_active: isActive,
      };
      const res = await fetch(
        editing ? `/api/commerce/products/${editing.id}` : "/api/commerce/products",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to save product");
        return;
      }
      toast.success(editing ? "Product updated" : "Product added");
      setModalOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(p: CatalogProduct) {
    const res = await fetch(`/api/commerce/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !p.is_active }),
    });
    if (res.ok) {
      setProducts((prev) =>
        prev.map((row) => (row.id === p.id ? { ...row, is_active: !p.is_active } : row)),
      );
    }
  }

  async function handleDelete(p: CatalogProduct) {
    const res = await fetch(`/api/commerce/products/${p.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Product deleted");
      setProducts((prev) => prev.filter((row) => row.id !== p.id));
    }
  }

  async function handleMetaSync() {
    if (!syncCatalogId.trim()) {
      toast.error("Enter a Meta Catalog ID");
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch("/api/commerce/products/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          whatsapp_config_id: syncConfigId || null,
          meta_catalog_id: syncCatalogId.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Meta Catalog sync failed");
        return;
      }
      toast.success(`Synced ${data.synced} product(s) from Meta`);
      setSyncOpen(false);
      await load();
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Product Catalog</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage products manually or sync from your Meta Commerce Catalog to send cards in WhatsApp.
          </p>
        </div>

        {canEdit && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setSyncOpen(true)}>
              <RefreshCw className="mr-1.5 size-4" />
              Sync Meta Catalog
            </Button>
            <Button onClick={openNew}>
              <Plus className="mr-1.5 size-4" />
              Add Product
            </Button>
          </div>
        )}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search products, SKU, category..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-12 text-center">
          <Package className="mx-auto size-10 text-muted-foreground/60" />
          <p className="mt-3 text-sm font-medium text-foreground">No products in your catalog yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Add products manually or sync from a connected Meta Commerce Catalog.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((p) => (
            <div
              key={p.id}
              className="flex flex-col overflow-hidden rounded-xl border border-border bg-card"
            >
              <div className="flex h-36 items-center justify-center bg-muted/50">
                {p.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" />
                ) : (
                  <Package className="size-8 text-muted-foreground/40" />
                )}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-foreground">{p.name}</h3>
                    {p.category && (
                      <p className="text-[11px] text-muted-foreground">{p.category}</p>
                    )}
                  </div>
                  <Badge variant={p.is_active ? "default" : "secondary"} className="text-[10px]">
                    {p.is_active ? "Active" : "Hidden"}
                  </Badge>
                </div>
                <p className="mt-2 text-base font-bold text-primary">
                  {formatMoney(p.price, p.currency)}
                </p>
                <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                  {p.sku && <span>SKU: {p.sku}</span>}
                  {p.stock_qty !== null && <span>Stock: {p.stock_qty}</span>}
                </div>
                {canEdit && (
                  <div className="mt-auto flex items-center justify-between border-t border-border/60 pt-3 mt-3">
                    <Switch checked={p.is_active} onCheckedChange={() => void handleToggleActive(p)} />
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        title="Edit product"
                      >
                        <Edit2 className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(p)}
                        className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title="Delete product"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Product" : "Add Product"}</DialogTitle>
            <DialogDescription>
              Products can be sent in WhatsApp chats as native catalog cards or formatted image/text messages.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label>Name *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Description</Label>
              <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label>Price</Label>
                <Input type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Currency</Label>
                <Input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
              </div>
              <div className="grid gap-1.5">
                <Label>Stock Qty</Label>
                <Input type="number" min={0} value={stockQty} onChange={(e) => setStockQty(e.target.value)} placeholder="Optional" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>SKU</Label>
                <Input value={sku} onChange={(e) => setSku(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Category</Label>
                <Input value={category} onChange={(e) => setCategory(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Image URL</Label>
              <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://..." />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Meta Catalog ID (optional)</Label>
                <Input value={metaCatalogId} onChange={(e) => setMetaCatalogId(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Retailer ID (optional)</Label>
                <Input value={retailerId} onChange={(e) => setRetailerId(e.target.value)} />
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <Label>Active in catalog</Label>
              <Switch checked={isActive} onCheckedChange={setIsActive} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              {editing ? "Save Changes" : "Add Product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Meta Sync Modal */}
      <Dialog open={syncOpen} onOpenChange={setSyncOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sync Meta Commerce Catalog</DialogTitle>
            <DialogDescription>
              Pull products from Meta Graph API using the selected WhatsApp number&apos;s access token.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label>WhatsApp Number</Label>
              <select
                value={syncConfigId}
                onChange={(e) => setSyncConfigId(e.target.value)}
                className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
              >
                {configs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} {c.display_phone_number ? `(${c.display_phone_number})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label>Meta Catalog ID *</Label>
              <Input
                value={syncCatalogId}
                onChange={(e) => setSyncCatalogId(e.target.value)}
                placeholder="e.g. 123456789012345"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSyncOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleMetaSync()} disabled={syncing}>
              {syncing ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Sync Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
