"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { getSiteUrl } from "@/lib/site-url";

interface GoogleSignInButtonProps {
  inviteToken?: string | null;
  onError?: (error: string) => void;
  disabled?: boolean;
  label?: string;
}

export function GoogleSignInButton({
  inviteToken,
  onError,
  disabled = false,
  label = "Continue with Google",
}: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false);
  const supabase = createClient();

  const handleSignIn = async () => {
    try {
      setLoading(true);
      const next = inviteToken
        ? `/join/${encodeURIComponent(inviteToken)}`
        : "/dashboard";
      const origin =
        typeof window !== "undefined" ? window.location.origin : getSiteUrl();
      const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent(next)}`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            prompt: "select_account",
          },
        },
      });

      if (error) {
        setLoading(false);
        const msg = /provider is not enabled|unsupported provider/i.test(
          error.message,
        )
          ? "Google Sign-In is not enabled yet in Supabase Auth (Authentication → Providers → Google)."
          : error.message;
        onError?.(msg);
      }
    } catch (err: unknown) {
      setLoading(false);
      const message =
        err instanceof Error ? err.message : "Failed to sign in with Google";
      onError?.(message);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleSignIn}
      disabled={disabled || loading}
      className="h-10 w-full border-border bg-card text-foreground hover:bg-muted/60 transition-colors"
    >
      {loading ? (
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-muted-foreground" />
      ) : (
        <GoogleIcon className="mr-2 h-4 w-4 shrink-0" />
      )}
      <span>{label}</span>
    </Button>
  );
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}
