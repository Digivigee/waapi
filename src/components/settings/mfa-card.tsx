'use client';

import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Loader2, ShieldCheck, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

export function MfaCard() {
  const [loading, setLoading] = useState(true);
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [enrolling, setEnrolling] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [disabling, setDisabling] = useState(false);

  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);

  const loadFactors = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) return;
      const totp = (data?.totp ?? []) as TotpFactor[];
      setFactors(totp.filter((f) => f.status === 'verified'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFactors();
  }, [loadFactors]);

  async function handleStartEnroll() {
    setEnrolling(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Digivigee API Authenticator',
      });
      if (error || !data) {
        toast.error(error?.message || 'Failed to start 2FA setup');
        return;
      }

      setPendingFactorId(data.id);
      setSecret(data.totp.secret);
      setCode('');

      // Render QR locally from otpauth URI — zero external QR image APIs!
      const uri = data.totp.uri;
      const png = await QRCode.toDataURL(uri, {
        width: 240,
        margin: 2,
        color: { dark: '#111827', light: '#FFFFFF' },
      });
      setQrDataUrl(png);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to enroll 2FA');
    } finally {
      setEnrolling(false);
    }
  }

  async function handleVerify() {
    if (!pendingFactorId || code.trim().length !== 6) {
      toast.error('Enter the 6-digit code from your authenticator app');
      return;
    }
    setVerifying(true);
    try {
      const supabase = createClient();
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
        factorId: pendingFactorId,
      });
      if (chErr || !challenge) {
        toast.error(chErr?.message || 'Failed to create MFA challenge');
        return;
      }
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: pendingFactorId,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (verErr) {
        toast.error(verErr.message || 'Invalid verification code');
        return;
      }
      toast.success('Two-Factor Authentication enabled');
      setPendingFactorId(null);
      setSecret(null);
      setQrDataUrl(null);
      setCode('');
      await loadFactors();
    } finally {
      setVerifying(false);
    }
  }

  async function handleCancelEnroll() {
    if (pendingFactorId) {
      const supabase = createClient();
      await supabase.auth.mfa.unenroll({ factorId: pendingFactorId }).catch(() => {});
    }
    setPendingFactorId(null);
    setSecret(null);
    setQrDataUrl(null);
    setCode('');
  }

  async function handleDisable(factorId: string) {
    if (!confirm('Disable Two-Factor Authentication for your account?')) return;
    setDisabling(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        toast.error(error.message || 'Failed to disable 2FA');
        return;
      }
      toast.success('Two-Factor Authentication disabled');
      await loadFactors();
    } finally {
      setDisabling(false);
    }
  }

  async function copySecret() {
    if (!secret) return;
    await navigator.clipboard.writeText(secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    toast.success('Secret key copied');
  }

  const isEnabled = factors.length > 0;

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Two-Factor Authentication (2FA)
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Protect your account using any TOTP authenticator app (Google Authenticator, Authy, 1Password).
          </p>
        </div>
        <Badge
          variant="outline"
          className={
            isEnabled
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
              : 'border-border bg-muted text-muted-foreground'
          }
        >
          {loading ? 'Checking...' : isEnabled ? 'Enabled' : 'Disabled'}
        </Badge>
      </div>

      {!loading && !isEnabled && !pendingFactorId && (
        <Button size="sm" onClick={() => void handleStartEnroll()} disabled={enrolling}>
          {enrolling && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          Enable 2FA
        </Button>
      )}

      {pendingFactorId && (
        <div className="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
          <p className="text-xs text-foreground">
            1. Scan this QR code with your authenticator app, or copy the manual secret key below.
          </p>
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            {qrDataUrl && (
              <div className="rounded-lg bg-white p-2 border border-border shrink-0">
                <img src={qrDataUrl} alt="2FA TOTP QR code" className="h-40 w-40" />
              </div>
            )}
            <div className="w-full space-y-3">
              {secret && (
                <div className="grid gap-1">
                  <Label className="text-xs">Manual Secret Key</Label>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 truncate rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs">
                      {secret}
                    </code>
                    <Button size="icon" variant="outline" onClick={() => void copySecret()}>
                      {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                </div>
              )}

              <div className="grid gap-1.5">
                <Label className="text-xs">2. Enter 6-Digit Verification Code</Label>
                <div className="flex items-center gap-2">
                  <Input
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="max-w-[140px] font-mono tracking-widest"
                  />
                  <Button size="sm" onClick={() => void handleVerify()} disabled={verifying || code.length !== 6}>
                    {verifying && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                    Verify &amp; Enable
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void handleCancelEnroll()}>
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {!loading && isEnabled && (
        <div className="space-y-2">
          {factors.map((f) => (
            <div
              key={f.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/50 px-3 py-2 text-xs"
            >
              <div>
                <p className="font-medium text-foreground">{f.friendly_name || 'Authenticator App'}</p>
                <p className="text-muted-foreground">Verified TOTP factor</p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleDisable(f.id)}
                disabled={disabling}
                className="border-red-500/30 text-red-400 hover:bg-red-500/10"
              >
                <ShieldOff className="h-3.5 w-3.5" />
                Disable
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
