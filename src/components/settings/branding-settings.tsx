'use client';

import { useEffect, useState } from 'react';
import { Globe, Loader2, Paintbrush, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SettingsPanelHead } from './settings-panel-head';

interface BrandingState {
  brand_name: string;
  logo_light_url: string;
  logo_dark_url: string;
  primary_color: string;
  custom_domain: string;
  support_email: string;
  hide_powered_by: boolean;
}

export function BrandingSettings() {
  const { accountRole } = useAuth();
  const canEdit = accountRole === 'owner' || accountRole === 'admin';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<BrandingState>({
    brand_name: '',
    logo_light_url: '',
    logo_dark_url: '',
    primary_color: '#10B981',
    custom_domain: '',
    support_email: '',
    hide_powered_by: false,
  });

  useEffect(() => {
    fetch('/api/settings/branding', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const b = d?.branding;
        if (b) {
          setForm({
            brand_name: b.brand_name ?? '',
            logo_light_url: b.logo_light_url ?? '',
            logo_dark_url: b.logo_dark_url ?? '',
            primary_color: b.primary_color ?? '#10B981',
            custom_domain: b.custom_domain ?? '',
            support_email: b.support_email ?? '',
            hide_powered_by: Boolean(b.hide_powered_by),
          });
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch('/api/settings/branding', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          primary_color: form.primary_color.trim() || null,
          custom_domain: form.custom_domain.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || 'Failed to save branding');
        return;
      }
      if (form.primary_color && /^#[0-9a-fA-F]{6}$/.test(form.primary_color.trim())) {
        document.documentElement.style.setProperty('--brand-primary', form.primary_color.trim());
      }
      toast.success('White-label branding saved');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="max-w-2xl animate-in fade-in-50 duration-200 space-y-6">
      <SettingsPanelHead
        title="White-Label Branding"
        description="Customize your workspace brand name, logos, primary accent color, and custom domain metadata."
      />

      {loading ? (
        <div className="flex h-36 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Brand Name</Label>
              <Input
                value={form.brand_name}
                onChange={(e) => setForm((f) => ({ ...f, brand_name: e.target.value }))}
                placeholder="Digivigee API"
                disabled={!canEdit}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Support Email</Label>
              <Input
                type="email"
                value={form.support_email}
                onChange={(e) => setForm((f) => ({ ...f, support_email: e.target.value }))}
                placeholder="support@yourcompany.com"
                disabled={!canEdit}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Light Mode Logo URL</Label>
              <Input
                value={form.logo_light_url}
                onChange={(e) => setForm((f) => ({ ...f, logo_light_url: e.target.value }))}
                placeholder="https://cdn.example.com/logo-light.png"
                disabled={!canEdit}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Dark Mode Logo URL</Label>
              <Input
                value={form.logo_dark_url}
                onChange={(e) => setForm((f) => ({ ...f, logo_dark_url: e.target.value }))}
                placeholder="https://cdn.example.com/logo-dark.png"
                disabled={!canEdit}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label className="flex items-center gap-1.5">
                <Paintbrush className="h-3.5 w-3.5 text-muted-foreground" />
                Primary Brand Color (Hex)
              </Label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(form.primary_color) ? form.primary_color : '#10B981'}
                  onChange={(e) => setForm((f) => ({ ...f, primary_color: e.target.value }))}
                  className="h-9 w-12 rounded border border-border bg-transparent p-0.5"
                  disabled={!canEdit}
                />
                <Input
                  value={form.primary_color}
                  onChange={(e) => setForm((f) => ({ ...f, primary_color: e.target.value }))}
                  placeholder="#10B981"
                  disabled={!canEdit}
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label className="flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                Custom Domain
              </Label>
              <Input
                value={form.custom_domain}
                onChange={(e) => setForm((f) => ({ ...f, custom_domain: e.target.value }))}
                placeholder="crm.yourcompany.com"
                disabled={!canEdit}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground pt-1">
            <input
              type="checkbox"
              checked={form.hide_powered_by}
              onChange={(e) => setForm((f) => ({ ...f, hide_powered_by: e.target.checked }))}
              disabled={!canEdit}
              className="h-4 w-4 accent-primary"
            />
            Hide &ldquo;Powered by Digivigee API&rdquo; footer badge
          </label>

          {canEdit ? (
            <div className="flex justify-end border-t border-border pt-4">
              <Button onClick={() => void handleSave()} disabled={saving}>
                {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
                Save Branding
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Only workspace owners and admins can modify branding settings.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
