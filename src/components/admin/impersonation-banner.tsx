"use client";

import { useEffect, useState } from "react";
import { LogOut, ShieldAlert } from "lucide-react";

export function ImpersonationBanner() {
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/admin/impersonate")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.isImpersonating) {
          setIsImpersonating(true);
        }
      })
      .catch(() => {});
  }, []);

  const handleExit = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/impersonate", { method: "DELETE" });
      if (res.ok) {
        window.location.href = "/admin/tenants";
      }
    } catch (err) {
      console.error("Failed to exit impersonation:", err);
    } finally {
      setLoading(false);
    }
  };

  if (!isImpersonating) return null;

  return (
    <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-semibold flex items-center justify-between shrink-0 shadow-md sticky top-0 z-50">
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0 text-slate-950" />
        <span>
          <strong>SUPER ADMIN MODE:</strong> You are currently viewing this workspace as a Digivigee API Administrator.
        </span>
      </div>
      <button
        onClick={handleExit}
        disabled={loading}
        className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-950 text-white text-xs font-bold hover:bg-slate-900 transition shadow-sm disabled:opacity-50"
      >
        <LogOut className="h-3.5 w-3.5" />
        {loading ? "Exiting..." : "Exit to Agency Admin"}
      </button>
    </div>
  );
}
