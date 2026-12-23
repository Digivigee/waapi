"use client";

import { useEffect, useState } from "react";
import { Briefcase, Loader2, Sparkles, Target } from "lucide-react";
import { toast } from "sonner";
import type { Conversation } from "@/types";
import { LeadTempBadge } from "./lead-temp-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface AiInsightsCardProps {
  conversation: Conversation | null;
}

interface PipelineStageOption {
  id: string;
  name: string;
}

export function AiInsightsCard({ conversation }: AiInsightsCardProps) {
  const [summary, setSummary] = useState<string | null>(null);
  const [nextAction, setNextAction] = useState<string | null>(null);
  const [sentiment, setSentiment] = useState<"positive" | "neutral" | "negative" | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [temperature, setTemperature] = useState<"hot" | "warm" | "cold" | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  const [busyAction, setBusyAction] = useState<"summary" | "score" | "deal" | null>(null);

  const [dealOpen, setDealOpen] = useState(false);
  const [dealTitle, setDealTitle] = useState("");
  const [dealValue, setDealValue] = useState("0");
  const [dealCurrency, setDealCurrency] = useState("INR");
  const [dealStageId, setDealStageId] = useState("");
  const [dealSummary, setDealSummary] = useState("");
  const [stages, setStages] = useState<PipelineStageOption[]>([]);
  const [existingDealId, setExistingDealId] = useState<string | null>(null);
  const [creatingDeal, setCreatingDeal] = useState(false);

  useEffect(() => {
    setSummary(conversation?.ai_summary ?? null);
    setNextAction(conversation?.ai_summary_next_action ?? null);
    setSentiment(conversation?.ai_sentiment ?? null);
    setScore(conversation?.lead_score ?? null);
    setTemperature(conversation?.lead_temperature ?? null);
    setReason(conversation?.lead_score_reason ?? null);
  }, [conversation]);

  if (!conversation) return null;

  async function handleSummarize() {
    if (!conversation) return;
    setBusyAction("summary");
    try {
      const res = await fetch("/api/ai/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conversation.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to summarize conversation");
        return;
      }
      setSummary(data.ai_summary ?? null);
      setNextAction(data.ai_summary_next_action ?? null);
      setSentiment(data.ai_sentiment ?? null);
      toast.success("Chat summarized");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleScoreLead() {
    if (!conversation) return;
    setBusyAction("score");
    try {
      const res = await fetch("/api/ai/score-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conversation.id, autoTag: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to score lead");
        return;
      }
      setScore(typeof data.lead_score === "number" ? data.lead_score : null);
      setTemperature(data.lead_temperature ?? null);
      setSentiment(data.ai_sentiment ?? null);
      setReason(data.lead_score_reason ?? null);
      toast.success(`Lead scored ${data.lead_score}/100 (${data.lead_temperature})`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleExtractDeal() {
    if (!conversation) return;
    setBusyAction("deal");
    try {
      const res = await fetch("/api/ai/extract-deal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conversation.id, create: false }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || "Failed to extract deal");
        return;
      }
      const c = data.candidate;
      setDealTitle(c?.title ?? "New WhatsApp Deal");
      setDealValue(String(c?.estimatedValue ?? 0));
      setDealCurrency(c?.currency ?? "INR");
      setDealStageId(c?.stageId ?? data.stages?.[0]?.id ?? "");
      setDealSummary(c?.summary ?? "");
      setStages(Array.isArray(data.stages) ? data.stages : []);
      setExistingDealId(data.existingDealId ?? null);
      setDealOpen(true);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmDeal() {
    if (!conversation || !dealTitle.trim()) return;
    setCreatingDeal(true);
    try {
      const res = await fetch("/api/ai/extract-deal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: conversation.id,
          create: true,
          forceCreate: true,
          title: dealTitle.trim(),
          estimatedValue: Number(dealValue) || 0,
          currency: dealCurrency,
          stageId: dealStageId || null,
          summary: dealSummary.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.createdDeal) {
        toast.error(data?.error || "Could not create deal (check pipeline setup)");
        return;
      }
      toast.success(`Deal "${dealTitle.trim()}" created`);
      setDealOpen(false);
    } finally {
      setCreatingDeal(false);
    }
  }

  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="flex items-center justify-between px-1">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <Sparkles className="h-3 w-3 text-primary" />
          AI Insights
        </span>
        <LeadTempBadge temperature={temperature} score={score} />
      </div>

      {(summary || nextAction || reason || sentiment) && (
        <div className="mt-2 space-y-2 rounded-lg border border-border bg-muted/40 p-2.5 text-xs">
          {summary && <p className="text-foreground/90 leading-relaxed">{summary}</p>}
          {nextAction && (
            <p className="text-muted-foreground">
              <strong className="text-foreground">Next:</strong> {nextAction}
            </p>
          )}
          {reason && (
            <p className="text-muted-foreground">
              <strong className="text-foreground">Score reason:</strong> {reason}
            </p>
          )}
          {sentiment && (
            <p className="capitalize text-[11px] text-muted-foreground">
              Sentiment: <span className="font-medium text-foreground">{sentiment}</span>
            </p>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => void handleSummarize()}
          disabled={busyAction !== null}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
        >
          {busyAction === "summary" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Sparkles className="size-3.5 text-primary" />
          )}
          Summarize Chat
        </button>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void handleScoreLead()}
            disabled={busyAction !== null}
            className="flex items-center justify-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            {busyAction === "score" ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Target className="size-3 text-primary" />
            )}
            Score Lead
          </button>
          <button
            type="button"
            onClick={() => void handleExtractDeal()}
            disabled={busyAction !== null}
            className="flex items-center justify-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            {busyAction === "deal" ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Briefcase className="size-3 text-primary" />
            )}
            Create Deal
          </button>
        </div>
      </div>

      <Dialog open={dealOpen} onOpenChange={setDealOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>AI Extracted Deal</DialogTitle>
            <DialogDescription>
              {existingDealId
                ? "An open deal already exists for this conversation. Confirm below to create another."
                : "Review and confirm the extracted deal details before creating it in your pipeline."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label>Deal Title *</Label>
              <Input value={dealTitle} onChange={(e) => setDealTitle(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Estimated Value</Label>
                <Input
                  type="number"
                  min={0}
                  value={dealValue}
                  onChange={(e) => setDealValue(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Currency</Label>
                <Input
                  value={dealCurrency}
                  onChange={(e) => setDealCurrency(e.target.value.toUpperCase())}
                />
              </div>
            </div>
            {stages.length > 0 && (
              <div className="grid gap-1.5">
                <Label>Pipeline Stage</Label>
                <select
                  value={dealStageId}
                  onChange={(e) => setDealStageId(e.target.value)}
                  className="h-9 rounded-md border border-border bg-background px-2.5 text-sm"
                >
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid gap-1.5">
              <Label>Summary</Label>
              <Textarea rows={2} value={dealSummary} onChange={(e) => setDealSummary(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDealOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleConfirmDeal()} disabled={creatingDeal || !dealTitle.trim()}>
              {creatingDeal ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
              Create Deal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
