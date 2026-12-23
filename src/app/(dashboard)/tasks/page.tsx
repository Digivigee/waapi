"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  Loader2,
  MessageSquare,
  Plus,
  Trash2,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useCan } from "@/hooks/use-can";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface TaskRecord {
  id: string;
  contact_id: string | null;
  deal_id: string | null;
  conversation_id: string | null;
  title: string;
  notes: string | null;
  priority: "low" | "medium" | "high";
  due_at: string;
  status: "pending" | "completed" | "cancelled";
  contact?: { id: string; name?: string | null; phone?: string | null } | null;
  deal?: { id: string; title?: string | null } | null;
}

const PRIORITY_STYLE: Record<TaskRecord["priority"], string> = {
  low: "border-border bg-muted text-muted-foreground",
  medium: "border-amber-500/30 bg-amber-500/10 text-amber-400",
  high: "border-red-500/30 bg-red-500/10 text-red-400",
};

function defaultDueLocal(): string {
  const dt = new Date(Date.now() + 2 * 60 * 60 * 1000);
  dt.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export default function TasksPage() {
  const canEdit = useCan("send-messages");
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"overdue" | "today" | "upcoming" | "completed">("today");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [dueAt, setDueAt] = useState(defaultDueLocal);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/tasks?due=${tab}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.tasks)) {
        setTasks(data.tasks as TaskRecord[]);
      }
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate() {
    if (!title.trim()) {
      toast.error("Task title is required");
      return;
    }
    const dt = new Date(dueAt);
    if (Number.isNaN(dt.getTime())) {
      toast.error("Pick a valid due date/time");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          notes: notes.trim() || null,
          priority,
          due_at: dt.toISOString(),
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d?.error || "Failed to create task");
        return;
      }
      toast.success("Follow-up task created");
      setTitle("");
      setNotes("");
      setDueAt(defaultDueLocal());
      setOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleComplete(task: TaskRecord) {
    const nextStatus = task.status === "completed" ? "pending" : "completed";
    const res = await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      toast.success(nextStatus === "completed" ? "Task completed" : "Task reopened");
      await load();
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/tasks/${id}`, { method: "DELETE" });
    if (res.ok) {
      setTasks((prev) => prev.filter((t) => t.id !== id));
      toast.success("Task deleted");
    }
  }

  const tabs: Array<{ id: typeof tab; label: string }> = [
    { id: "overdue", label: "Overdue" },
    { id: "today", label: "Today" },
    { id: "upcoming", label: "Upcoming" },
    { id: "completed", label: "Completed" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Follow-Up Tasks</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track daily customer follow-ups with automatic in-app reminders when due.
          </p>
        </div>

        {canEdit && (
          <Button onClick={() => setOpen(true)}>
            <Plus className="mr-1.5 size-4" />
            New Task
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === t.id
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : tasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          No {tab} follow-up tasks.
        </div>
      ) : (
        <div className="space-y-2.5">
          {tasks.map((task) => (
            <div
              key={task.id}
              className="flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3"
            >
              <button
                type="button"
                onClick={() => canEdit && void handleToggleComplete(task)}
                className="mt-0.5 text-muted-foreground hover:text-primary"
                title={task.status === "completed" ? "Reopen task" : "Mark complete"}
              >
                {task.status === "completed" ? (
                  <CheckCircle2 className="size-5 text-primary" />
                ) : (
                  <Circle className="size-5" />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-sm font-medium ${
                      task.status === "completed" ? "line-through text-muted-foreground" : "text-foreground"
                    }`}
                  >
                    {task.title}
                  </span>
                  <Badge variant="outline" className={`capitalize text-[10px] ${PRIORITY_STYLE[task.priority]}`}>
                    {task.priority}
                  </Badge>
                </div>
                {task.notes && <p className="mt-1 text-xs text-muted-foreground">{task.notes}</p>}
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                  <span>Due: {format(new Date(task.due_at), "MMM d, yyyy HH:mm")}</span>
                  {task.contact && (
                    <span>Contact: {task.contact.name || task.contact.phone}</span>
                  )}
                  {task.deal?.title && <span>Deal: {task.deal.title}</span>}
                  {task.conversation_id && (
                    <Link
                      href={`/inbox?conversationId=${task.conversation_id}`}
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <MessageSquare className="size-3" />
                      Open Chat
                    </Link>
                  )}
                </div>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => void handleDelete(task.id)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  title="Delete task"
                >
                  <Trash2 className="size-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Follow-Up Task</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label>Title *</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Call back regarding bulk quote" />
            </div>
            <div className="grid gap-1.5">
              <Label>Notes</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Priority</Label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as "low" | "medium" | "high")}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Due At *</Label>
                <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleCreate()} disabled={saving}>
              {saving ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Create Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
