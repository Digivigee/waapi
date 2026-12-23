'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import {
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Loader2,
  Copy,
  Star,
  Pencil,
  Trash2,
  RefreshCw,
  Send,
  Sparkles,
  Eye,
  EyeOff,
  Phone,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SettingsPanelHead } from './settings-panel-head';
import type { WhatsAppConfigSummary } from '@/types';

const PAGE_SIZE = 20;
const META_ID_RE = /^\d+$/;

type MetaErrorMeta = {
  code: number | null;
  subcode: number | null;
  fbtrace_id: string | null;
  step: string;
  field?: string | null;
  message?: string | null;
};

type VerifyResult = {
  connected: boolean;
  message?: string;
  reason?: string;
  meta?: MetaErrorMeta | null;
  phone_info?: {
    display_phone_number?: string;
    verified_name?: string;
    quality_rating?: string;
  };
  waba_subscription?: {
    checked: boolean;
    subscribed: boolean | null;
    app_id_match: boolean | null;
    error?: string;
  };
};

interface ConfigListResponse {
  connected: boolean;
  configs: WhatsAppConfigSummary[];
  total: number;
  all_total?: number;
  connected_count?: number;
  page: number;
  limit: number;
  max_whatsapp_numbers: number | null;
}

export function WhatsAppConfig() {
  const { accountId, loading: authLoading, profileLoading, canEditSettings } = useAuth();

  const [loading, setLoading] = useState(true);
  const [configs, setConfigs] = useState<WhatsAppConfigSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [allTotal, setAllTotal] = useState(0);
  const [connectedCount, setConnectedCount] = useState(0);
  const [maxWhatsApp, setMaxWhatsApp] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Row action states
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [verifyModal, setVerifyModal] = useState<{
    config: WhatsAppConfigSummary;
    result: VerifyResult;
  } | null>(null);

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<WhatsAppConfigSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<{ message: string; meta?: MetaErrorMeta | null } | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [showAppSecret, setShowAppSecret] = useState(false);

  const [label, setLabel] = useState('');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [pin, setPin] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [appId, setAppId] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [mirrorMedia, setMirrorMedia] = useState(true);

  // Test message modal
  const [testTarget, setTestTarget] = useState<WhatsAppConfigSummary | null>(null);
  const [testRecipient, setTestRecipient] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<WhatsAppConfigSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const webhookUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/api/whatsapp/webhook`;
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(id);
  }, [search]);

  const fetchConfigs = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (debouncedSearch) qs.set('search', debouncedSearch);
      const res = await fetch(`/api/whatsapp/config?${qs.toString()}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as ConfigListResponse;
      setConfigs(Array.isArray(data.configs) ? data.configs : []);
      setTotal(data.total ?? 0);
      setAllTotal(data.all_total ?? data.total ?? 0);
      setConnectedCount(
        data.connected_count ??
          (Array.isArray(data.configs)
            ? data.configs.filter((c) => c.status === 'connected' && c.is_active).length
            : 0),
      );
      setMaxWhatsApp(data.max_whatsapp_numbers ?? null);
    } catch {
      toast.error('Failed to load WhatsApp numbers');
    } finally {
      setLoading(false);
    }
  }, [accountId, page, debouncedSearch]);

  useEffect(() => {
    if (authLoading || profileLoading) return;
    if (!accountId) {
      setLoading(false);
      return;
    }
    void fetchConfigs();
  }, [authLoading, profileLoading, accountId, fetchConfigs]);

  const resetForm = () => {
    setLabel('');
    setPhoneNumberId('');
    setWabaId('');
    setAccessToken('');
    setVerifyToken('');
    setPin('');
    setAppSecret('');
    setAppId('');
    setIsDefault(allTotal === 0);
    setMirrorMedia(true);
    setShowToken(false);
    setShowAppSecret(false);
    setFormError(null);
  };

  const openAddModal = () => {
    setEditing(null);
    resetForm();
    setFormOpen(true);
  };

  const openEditModal = (row: WhatsAppConfigSummary) => {
    setEditing(row);
    setLabel(row.label);
    setPhoneNumberId(row.phone_number_id);
    setWabaId(row.waba_id ?? '');
    setAccessToken('');
    setVerifyToken('');
    setPin('');
    setAppSecret('');
    setAppId(row.app_id ?? '');
    setIsDefault(row.is_default);
    setMirrorMedia(row.mirror_inbound_media);
    setShowToken(false);
    setShowAppSecret(false);
    setFormError(null);
    setFormOpen(true);
  };

  const handleGenerateVerifyToken = () => {
    const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(8)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    setVerifyToken(`raas_verify_${randomHex}`);
    toast.success('Generated random verify token');
  };

  const handleCopy = (value: string, name: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    toast.success(`${name} copied to clipboard`);
  };

  const handleSave = async () => {
    setFormError(null);
    const trimmedLabel = label.trim();
    const trimmedPhoneId = phoneNumberId.trim();
    const trimmedWabaId = wabaId.trim();
    const trimmedToken = accessToken.trim();
    const trimmedPin = pin.trim();
    const trimmedAppId = appId.trim();

    if (!trimmedPhoneId || !META_ID_RE.test(trimmedPhoneId)) {
      setFormError({ message: 'Phone Number ID must contain only numeric digits.' });
      return;
    }
    if (trimmedWabaId && !META_ID_RE.test(trimmedWabaId)) {
      setFormError({ message: 'WABA ID must contain only numeric digits.' });
      return;
    }
    if (trimmedAppId && !META_ID_RE.test(trimmedAppId)) {
      setFormError({ message: 'Meta App ID must contain only numeric digits.' });
      return;
    }
    if (!editing && !trimmedToken) {
      setFormError({ message: 'Access Token is required when adding a new WhatsApp number.' });
      return;
    }
    if (trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
      setFormError({ message: 'Two-step verification PIN must be exactly 6 digits.' });
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        label: trimmedLabel || (editing ? editing.label : 'Primary'),
        phone_number_id: trimmedPhoneId,
        waba_id: trimmedWabaId || null,
        app_id: trimmedAppId || null,
        mirror_inbound_media: mirrorMedia,
      };
      if (trimmedToken) payload.access_token = trimmedToken;
      if (verifyToken.trim()) payload.verify_token = verifyToken.trim();
      if (appSecret.trim()) payload.app_secret = appSecret.trim();
      if (trimmedPin) payload.pin = trimmedPin;
      if (isDefault) payload.is_default = true;

      const res = await fetch(
        editing ? `/api/whatsapp/config/${editing.id}` : '/api/whatsapp/config',
        {
          method: editing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setFormError({ message: data.error || `HTTP ${res.status}`, meta: data.meta ?? null });
        return;
      }

      if (data.registration_error) {
        toast.warning('Saved with registration warning', {
          description: data.registration_error,
        });
      } else {
        toast.success(
          editing ? 'WhatsApp number updated' : 'WhatsApp number connected!',
        );
      }

      setFormOpen(false);
      await fetchConfigs();
    } catch (err) {
      setFormError({
        message: err instanceof Error ? err.message : 'Network error saving configuration',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async (row: WhatsAppConfigSummary) => {
    setVerifyingId(row.id);
    try {
      const res = await fetch(`/api/whatsapp/config/${row.id}`, {
        cache: 'no-store',
      });
      const result = (await res.json()) as VerifyResult;
      setVerifyModal({ config: row, result });
    } catch {
      toast.error('Verification request failed');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleToggleActive = async (row: WhatsAppConfigSummary, nextActive: boolean) => {
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/whatsapp/config/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Failed to update status');
        return;
      }
      toast.success(nextActive ? `${row.label} enabled` : `${row.label} paused`);
      await fetchConfigs();
    } finally {
      setBusyId(null);
    }
  };

  const handleSetDefault = async (row: WhatsAppConfigSummary) => {
    if (row.is_default) return;
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/whatsapp/config/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_default: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Failed to update default number');
        return;
      }
      toast.success(`${row.label} is now the default number`);
      await fetchConfigs();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/whatsapp/config/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Failed to delete WhatsApp number');
        return;
      }
      toast.success(`${deleteTarget.label} removed`);
      setDeleteTarget(null);
      await fetchConfigs();
    } finally {
      setDeleting(false);
    }
  };

  const handleSendTest = async () => {
    if (!testTarget || !testRecipient.trim()) {
      toast.error('Enter a recipient phone number with country code (e.g. +919876543210)');
      return;
    }
    setSendingTest(true);
    try {
      const res = await fetch('/api/whatsapp/test-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          configId: testTarget.id,
          recipientPhone: testRecipient.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Failed to send test message', {
          description: data.details,
        });
        return;
      }
      toast.success(`Test message sent from ${testTarget.label}!`);
      setTestTarget(null);
      setTestRecipient('');
    } finally {
      setSendingTest(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const quotaLabel =
    maxWhatsApp === null || maxWhatsApp < 0
      ? `${connectedCount} connected · Unlimited`
      : `${connectedCount} / ${maxWhatsApp} connected`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <SettingsPanelHead
          title="WhatsApp Numbers"
          description="Connect and manage unlimited Meta WhatsApp Business Cloud API numbers and WABAs in one workspace."
        />
        <div className="flex items-center gap-3 shrink-0">
          <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 px-3 py-1 text-xs font-medium">
            {quotaLabel}
          </Badge>
          {canEditSettings && Boolean(process.env.NEXT_PUBLIC_META_EMBEDDED_CONFIG_ID) && (
            <Button
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                const cfgId = process.env.NEXT_PUBLIC_META_EMBEDDED_CONFIG_ID;
                toast.info(`Meta Embedded Signup ready (config_id: ${cfgId}). Pass the OAuth code to POST /api/whatsapp/embedded-signup/exchange.`);
              }}
            >
              <Sparkles className="h-4 w-4 text-primary" />
              Connect with Meta
            </Button>
          )}
          {canEditSettings && (
            <Button onClick={openAddModal} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Add WhatsApp Number
            </Button>
          )}
        </div>
      </div>

      {/* Shared Webhook Callback URL */}
      <div className="rounded-xl border border-border bg-card/60 p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Shared Webhook Callback URL
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground truncate font-mono">
            {webhookUrl || '/api/whatsapp/webhook'}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 shrink-0"
          onClick={() => handleCopy(webhookUrl, 'Webhook URL')}
        >
          <Copy className="h-3.5 w-3.5" />
          Copy URL
        </Button>
      </div>

      {/* Search & Refresh */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by label, phone number, Phone ID, or WABA ID..."
            className="pl-9"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void fetchConfigs()}
          disabled={loading}
          className="gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Numbers Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : configs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center space-y-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <Phone className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                {debouncedSearch
                  ? 'No WhatsApp numbers match your search'
                  : 'No WhatsApp numbers connected yet'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {debouncedSearch
                  ? 'Try clearing the search query to view all numbers.'
                  : 'Add your first Meta WhatsApp Cloud API number to start receiving and sending messages.'}
              </p>
            </div>
            {!debouncedSearch && canEditSettings && (
              <Button onClick={openAddModal} size="sm" className="gap-1.5">
                <Plus className="h-4 w-4" />
                Add WhatsApp Number
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Label &amp; Number</th>
                  <th className="px-4 py-3 font-medium">Phone ID</th>
                  <th className="px-4 py-3 font-medium">WABA ID</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Active</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {configs.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground">{row.label}</span>
                        {row.is_default && (
                          <Badge
                            variant="outline"
                            className="border-amber-500/30 bg-amber-500/10 text-amber-400 text-[10px] px-1.5 py-0 gap-1"
                          >
                            <Star className="h-2.5 w-2.5 fill-current" />
                            Default
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                        {row.display_phone_number || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <span>{row.phone_number_id}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(row.phone_number_id, 'Phone Number ID')}
                          className="text-muted-foreground hover:text-foreground"
                          title="Copy Phone Number ID"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {row.waba_id || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        {row.status === 'connected' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Connected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-400">
                            <XCircle className="h-3.5 w-3.5" />
                            Disconnected
                          </span>
                        )}
                        {row.last_registration_error && (
                          <span
                            className="text-[10px] text-amber-400 max-w-[200px] truncate"
                            title={row.last_registration_error}
                          >
                            {row.last_registration_error}
                          </span>
                        )}
                        {row.has_app_secret && (
                          <span className="text-[10px] text-muted-foreground">
                            Custom App Secret
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Switch
                        checked={row.is_active}
                        disabled={!canEditSettings || busyId === row.id}
                        onCheckedChange={(checked) => void handleToggleActive(row, checked)}
                        aria-label={`Toggle ${row.label} active`}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs gap-1"
                          disabled={verifyingId === row.id}
                          onClick={() => void handleVerify(row)}
                          title="Verify with Meta"
                        >
                          {verifyingId === row.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          Verify
                        </Button>
                        {canEditSettings && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2 text-xs"
                              onClick={() => setTestTarget(row)}
                              title="Send test message"
                            >
                              <Send className="h-3.5 w-3.5" />
                            </Button>
                            {!row.is_default && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2 text-xs"
                                disabled={busyId === row.id}
                                onClick={() => void handleSetDefault(row)}
                                title="Set as default"
                              >
                                <Star className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2 text-xs"
                              onClick={() => openEditModal(row)}
                              title="Edit"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2 text-xs text-red-400 hover:text-red-300"
                              onClick={() => setDeleteTarget(row)}
                              title="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span>
              Page {page} of {totalPages} ({total} numbers)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${editing.label}` : 'Add WhatsApp Number'}
            </DialogTitle>
            <DialogDescription>
              {quotaLabel}. Credentials are encrypted with AES-256-GCM before storage.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {formError && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Connection Error</AlertTitle>
                <AlertDescription className="text-xs space-y-1">
                  <p>{formError.message}</p>
                  {formError.meta?.fbtrace_id && (
                    <p className="font-mono opacity-80">
                      Code {formError.meta.code ?? '—'} · Trace {formError.meta.fbtrace_id}
                    </p>
                  )}
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="wa-label">Label</Label>
              <Input
                id="wa-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Sales Mumbai, Support, Brand 2"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wa-phone-id">Phone Number ID *</Label>
                <Input
                  id="wa-phone-id"
                  value={phoneNumberId}
                  onChange={(e) => setPhoneNumberId(e.target.value)}
                  placeholder="123456789012345"
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wa-waba-id">WABA ID</Label>
                <Input
                  id="wa-waba-id"
                  value={wabaId}
                  onChange={(e) => setWabaId(e.target.value)}
                  placeholder="987654321098765"
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wa-token">
                Permanent Access Token {editing ? '(leave blank to keep current)' : '*'}
              </Label>
              <div className="relative">
                <Input
                  id="wa-token"
                  type={showToken ? 'text' : 'password'}
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  placeholder={editing ? '••••••••••••••••' : 'EAA...'}
                  className="pr-10 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="wa-verify-token">
                  Webhook Verify Token {editing ? '(leave blank to keep current)' : ''}
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[11px] gap-1"
                  onClick={handleGenerateVerifyToken}
                >
                  <Sparkles className="h-3 w-3" />
                  Generate
                </Button>
              </div>
              <Input
                id="wa-verify-token"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                placeholder={editing ? 'Leave blank to keep existing token' : 'raas_verify_...'}
                className="font-mono text-xs"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wa-pin">Two-Step PIN (optional)</Label>
                <Input
                  id="wa-pin"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="6-digit PIN"
                  maxLength={6}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wa-app-id">Meta App ID (optional)</Label>
                <Input
                  id="wa-app-id"
                  value={appId}
                  onChange={(e) => setAppId(e.target.value)}
                  placeholder="Override META_APP_ID"
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wa-app-secret">
                Meta App Secret (optional — for BYO Meta App)
              </Label>
              <div className="relative">
                <Input
                  id="wa-app-secret"
                  type={showAppSecret ? 'text' : 'password'}
                  value={appSecret}
                  onChange={(e) => setAppSecret(e.target.value)}
                  placeholder={editing?.has_app_secret ? '•••••••••••••••• (saved)' : 'App Secret'}
                  className="pr-10 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowAppSecret((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showAppSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <p className="text-xs font-medium text-foreground">Mirror inbound media</p>
                <p className="text-[11px] text-muted-foreground">
                  Save received media to storage so attachments never expire.
                </p>
              </div>
              <Switch checked={mirrorMedia} onCheckedChange={setMirrorMedia} />
            </div>

            {!editing?.is_default && (
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <p className="text-xs font-medium text-foreground">Set as default number</p>
                  <p className="text-[11px] text-muted-foreground">
                    Used when no specific WhatsApp number is selected.
                  </p>
                </div>
                <Switch checked={isDefault} onCheckedChange={setIsDefault} />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void handleSave()} disabled={saving} className="gap-1.5">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Save Changes' : 'Connect Number'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Verify Result Dialog */}
      <Dialog open={!!verifyModal} onOpenChange={(o) => !o && setVerifyModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Verification: {verifyModal?.config.label}</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              Phone ID: {verifyModal?.config.phone_number_id}
            </DialogDescription>
          </DialogHeader>
          {verifyModal && (
            <div className="space-y-3 text-sm">
              {verifyModal.result.connected ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-400 space-y-1">
                  <p className="font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    Connected to Meta Cloud API
                  </p>
                  {verifyModal.result.phone_info?.display_phone_number && (
                    <p className="text-xs font-mono">
                      Number: {verifyModal.result.phone_info.display_phone_number}
                    </p>
                  )}
                  {verifyModal.result.phone_info?.verified_name && (
                    <p className="text-xs">
                      Name: {verifyModal.result.phone_info.verified_name}
                    </p>
                  )}
                </div>
              ) : (
                <Alert variant="destructive">
                  <XCircle className="h-4 w-4" />
                  <AlertTitle>Verification Failed</AlertTitle>
                  <AlertDescription className="text-xs">
                    {verifyModal.result.message || 'Could not reach Meta Graph API.'}
                  </AlertDescription>
                </Alert>
              )}

              {verifyModal.result.waba_subscription?.checked && (
                <div className="rounded-lg border border-border p-3 text-xs space-y-1">
                  <p className="font-medium text-foreground">WABA Webhook Subscription</p>
                  <p className="text-muted-foreground">
                    Subscribed:{' '}
                    {verifyModal.result.waba_subscription.subscribed === true
                      ? 'Yes'
                      : verifyModal.result.waba_subscription.subscribed === false
                        ? 'No — click Edit & Save to re-subscribe'
                        : 'Unknown'}
                  </p>
                  {verifyModal.result.waba_subscription.error && (
                    <p className="text-amber-400">{verifyModal.result.waba_subscription.error}</p>
                  )}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setVerifyModal(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Test Message Dialog */}
      <Dialog open={!!testTarget} onOpenChange={(o) => !o && setTestTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Send Test Message</DialogTitle>
            <DialogDescription>
              Send a verification message from <strong>{testTarget?.label}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="wa-test-recipient">Recipient Phone (E.164)</Label>
            <Input
              id="wa-test-recipient"
              value={testRecipient}
              onChange={(e) => setTestRecipient(e.target.value)}
              placeholder="+919876543210"
              className="font-mono"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTestTarget(null)} disabled={sendingTest}>
              Cancel
            </Button>
            <Button onClick={() => void handleSendTest()} disabled={sendingTest} className="gap-1.5">
              {sendingTest && <Loader2 className="h-4 w-4 animate-spin" />}
              Send Test
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove WhatsApp Number?</DialogTitle>
            <DialogDescription>
              Remove <strong>{deleteTarget?.label}</strong> (
              <span className="font-mono">{deleteTarget?.phone_number_id}</span>) from this
              workspace? Existing conversations will be preserved.
              {deleteTarget?.is_default
                ? ' Another active number will automatically be promoted to default.'
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleDelete()}
              disabled={deleting}
              className="gap-1.5"
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
