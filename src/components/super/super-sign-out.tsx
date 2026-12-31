"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function SuperSignOutButton() {
  const [loading, setLoading] = useState(false);

  const handleSignOut = async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      window.location.href = "/super/login";
    }
  };

  return (
    <button
      onClick={handleSignOut}
      disabled={loading}
      className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-semibold text-blue-100/80 transition hover:border-red-500/35 hover:bg-red-500/15 hover:text-red-200 disabled:opacity-50"
    >
      <LogOut className="h-4 w-4 shrink-0" />
      <span>{loading ? "Signing out..." : "Sign out"}</span>
    </button>
  );
}
