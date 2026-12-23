"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Loader2, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ScheduledMessage } from "@/lib/inbox/productivity";

interface ScheduleMessageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  whatsappConfigId?: string | null;
  initialBody?: string;
  onScheduled?: (bodyCleared: boolean) => void;
}

function defaultDateTimeLocal(): string {
  const dt = new Date(Date.now() + 60 * 60 * 1000);
  dt.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function ScheduleMessageDialog({
  open,
  onOpenChange,
  conversationId,
  whatsappConfigId,
  initialBody = "",
  onScheduled,
}: ScheduleMessageDialogProps) {
  const [body, setBody] = useState(initialBody);
  const [scheduledFor, setScheduledFor] = useState(defaultDateTimeLocal);
  const [submitting, setSubmitting] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [pending, setPending] = useState<ScheduledMessage[]>([]);

  const loadPending = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch(
        `/api/inbox/scheduled?conversationId=${encodeURIComponent(conversationId)}&status=pending`,
        { cache: "no-store" },
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.scheduledMessages)) {
        setPending(data.scheduledMessages as ScheduledMessage[]);
      }
    } finally {
      setLoadingList(false);
    }
  }, [conversationId]);

  useEffect(() => {
    if (!open) return;
    setBody(initialBody);
    setScheduledFor(defaultDateTimeLocal());
    void loadPending();
  }, [open, initialBody, loadPending]);

  async function handleSchedule() {
    const trimmed = body.trim();
    if (!trimmed) {
      toast.error("Enter a message to schedule");
      return;
    }
    const dt = new Date(scheduledFor);
    if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
      toast.error("Pick a future date and time");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/inbox/scheduled", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversationId,
          whatsapp_config_id: whatsappConfigId ?? null,
          message_type: "text",
          body: trimmed,
          scheduled_for: dt.toISOString(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to schedule message");
        return;
      }
      toast.success("Message scheduled");
      setBody("");
      onScheduled?.(Boolean(initialBody.trim()));
      await loadPending();
    } catch {
      toast.error("Failed to schedule message");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(id: string) {
    try {
      const res = await fetch(`/api/inbox/scheduled/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        toast.error("Failed to cancel scheduled message");
        return;
      }
      setPending((prev) => prev.filter((item) => item.id !== id));
      toast.success("Scheduled message cancelled");
    } catch {
      toast.error("Failed to cancel scheduled message");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="size-4 text-primary" />
            Schedule Message
          </DialogTitle>
          <DialogDescription>
            Queue a WhatsApp message to be sent automatically from this chat&apos;s number.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="schedule-body">Message</Label>
            <Textarea
              id="schedule-body"
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your scheduled message..."
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="schedule-datetime">Send at</Label>
            <Input
              id="schedule-datetime"
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
            />
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-xs font-medium text-muted-foreground">
              Pending for this chat ({pending.length})
            </p>
            {loadingList ? (
              <div className="flex justify-center py-3">
                <Loader2 className="size-4 animate-spin text-muted-foreground" />
              </div>
            ) : pending.length === 0 ? (
              <p className="text-xs text-muted-foreground">No pending scheduled messages.</p>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {pending.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-foreground">
                        {item.body || item.template_name || "Scheduled message"}
                      </p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {format(new Date(item.scheduled_for), "MMM d, yyyy HH:mm")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCancel(item.id)}
                      title="Cancel scheduled message"
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button onClick={() => void handleSchedule()} disabled={submitting || !body.trim()}>
            {submitting ? (
              <>
                <Loader2 className="mr-1.5 size-4 animate-spin" />
                Scheduling...
              </>
            ) : (
              "Schedule"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
