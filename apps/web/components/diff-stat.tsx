"use client";

import { cn } from "@/lib/utils";

type LineStatProps = {
  added?: number;
  removed?: number;
  className?: string;
};

const lineTone = {
  add: "text-emerald-600",
  remove: "text-rose-600",
};

export function LineStat({ added, removed, className }: LineStatProps) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-xs font-semibold", className)}>
      {typeof added === "number" && <span className={lineTone.add}>+{added}</span>}
      {typeof removed === "number" && <span className={lineTone.remove}>-{removed}</span>}
    </span>
  );
}
