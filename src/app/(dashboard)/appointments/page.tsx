"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, CheckCircle2, Clock, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface AppointmentRow {
  id: string;
  title: string;
  notes: string | null;
  start_at: string;
  end_at: string;
  status: "scheduled" | "confirmed" | "completed" | "cancelled" | "no_show";
  google_event_id: string | null;
  contact?: { id: string; name: string | null; phone: string | null } | null;
}

function statusClass(status: string): string {
  if (status === "confirmed") return "border-emerald-500/40 bg-emerald-500/10 text-emerald-400";
  if (status === "completed") return "border-primary/40 bg-primary/10 text-primary";
  if (status === "cancelled" || status === "no_show") return "border-red-500/40 bg-red-500/10 text-red-400";
  return "border-amber-500/40 bg-amber-500/10 text-amber-400";
}

function defaultStartLocal(): string {
  const dt = new Date(Date.now() + 2 * 3600_000);
  dt.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:00`;
}

export default function AppointmentsPage() {
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [startLocal, setStartLocal] = useState(defaultStartLocal);
  const [durationMins, setDurationMins] = useState("30");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter !== "all" ? `?status=${statusFilter}` : "";
      const res = await fetch(`/api/appointments${qs}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setAppointments((d.appointments ?? []) as AppointmentRow[]);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate() {
    if (!title.trim() || !startLocal) {
      toast.error("Title and start time are required");
      return;
    }
    const start = new Date(startLocal);
    const end = new Date(start.getTime() + Math.max(15, Number(durationMins) || 30) * 60_000);
    setSaving(true);
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          notes: notes.trim() || null,
          start_at: start.toISOString(),
          end_at: end.toISOString(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to book appointment");
        return;
      }
      toast.success("Appointment scheduled");
      setTitle("");
      setNotes("");
      setOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(id: string, status: AppointmentRow["status"]) {
    const res = await fetch(`/api/appointments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      toast.error("Failed to update appointment");
      return;
    }
    toast.success(`Marked ${status}`);
    await load();
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this appointment?")) return;
    const res = await fetch(`/api/appointments/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete appointment");
      return;
    }
    toast.success("Appointment deleted");
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Calendar className="h-6 w-6 text-primary" />
            Appointments
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Schedule customer demos &amp; bookings with overlap warnings, WhatsApp reminders, and optional Google Calendar sync.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          New Appointment
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {["all", "scheduled", "confirmed", "completed", "cancelled"].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-full border px-3 py-1 text-xs capitalize transition-colors ${
              statusFilter === st
                ? "border-primary bg-primary/10 text-primary font-medium"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : appointments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">
          No appointments found.
        </div>
      ) : (
        <div className="space-y-3">
          {appointments.map((appt) => (
            <div key={appt.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold text-foreground">{appt.title}</h2>
                  <Badge variant="outline" className={statusClass(appt.status)}>
                    {appt.status}
                  </Badge>
                  {appt.google_event_id && (
                    <Badge variant="outline" className="text-[10px] border-blue-500/30 bg-blue-500/10 text-blue-400">
                      Google Cal Synced
                    </Badge>
                  )}
                </div>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  {new Date(appt.start_at).toLocaleString()} – {new Date(appt.end_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  {appt.contact?.name ? ` · ${appt.contact.name}` : ""}
                </p>
                {appt.notes && <p className="text-xs text-muted-foreground">{appt.notes}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {appt.status === "scheduled" && (
                  <Button size="sm" variant="outline" onClick={() => void updateStatus(appt.id, "confirmed")}>
                    Confirm
                  </Button>
                )}
                {(appt.status === "scheduled" || appt.status === "confirmed") && (
                  <Button size="sm" variant="outline" onClick={() => void updateStatus(appt.id, "completed")}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Complete
                  </Button>
                )}
                <Button size="icon" variant="ghost" onClick={() => void handleDelete(appt.id)}>
                  <Trash2 className="h-3.5 w-3.5 text-red-400" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Book Appointment</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1">
              <Label className="text-xs">Title *</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Product Demo Call" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1">
                <Label className="text-xs">Start Time *</Label>
                <Input type="datetime-local" value={startLocal} onChange={(e) => setStartLocal(e.target.value)} />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Duration (min)</Label>
                <Input type="number" min={15} step={15} value={durationMins} onChange={(e) => setDurationMins(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1">
              <Label className="text-xs">Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Agenda or link" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleCreate()} disabled={saving}>
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
