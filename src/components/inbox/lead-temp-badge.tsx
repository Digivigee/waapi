"use client";

import { Flame, Snowflake, Thermometer } from "lucide-react";
import { cn } from "@/lib/utils";

interface LeadTempBadgeProps {
  temperature?: "hot" | "warm" | "cold" | null;
  score?: number | null;
  className?: string;
}

export function LeadTempBadge({ temperature, score, className }: LeadTempBadgeProps) {
  if (!temperature) return null;

  const meta =
    temperature === "hot"
      ? {
          label: "Hot",
          icon: Flame,
          classes: "border-red-500/35 bg-red-500/15 text-red-400",
        }
      : temperature === "warm"
        ? {
            label: "Warm",
            icon: Thermometer,
            classes: "border-amber-500/35 bg-amber-500/15 text-amber-400",
          }
        : {
            label: "Cold",
            icon: Snowflake,
            classes: "border-blue-500/35 bg-blue-500/15 text-blue-400",
          };

  const Icon = meta.icon;
  const title =
    typeof score === "number" ? `Lead score: ${score}/100 (${meta.label})` : meta.label;

  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-0.5 rounded border px-1.5 py-0 text-[10px] font-medium",
        meta.classes,
        className,
      )}
    >
      <Icon className="h-2.5 w-2.5" />
      {meta.label}
      {typeof score === "number" ? ` · ${score}` : ""}
    </span>
  );
}
