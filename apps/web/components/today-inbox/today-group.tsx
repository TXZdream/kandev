"use client";

import {
  IconChevronDown,
  IconAlertCircle,
  IconCircleCheck,
  IconLoader2,
} from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import { useState, type ReactNode } from "react";

const groupIcons = { "needs-you": IconAlertCircle, done: IconCircleCheck, running: IconLoader2 };

export function TodayGroup({
  id,
  title,
  count,
  children,
}: {
  id: keyof typeof groupIcons;
  title: string;
  count: number;
  children: ReactNode;
}) {
  const Icon = groupIcons[id];
  const headingId = `today-group-${id}-heading`;
  const [expanded, setExpanded] = useState<boolean>();
  const attention = id === "needs-you" && count > 0;
  const open = expanded ?? attention;
  const regionId = `today-content-${id}`;
  return (
    <section aria-labelledby={headingId} data-testid={`today-group-${id}`} className="contents">
      <h3 id={headingId}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setExpanded(!open)}
          data-testid={`today-toggle-${id}`}
          className={cn(
            "flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring max-md:h-11 pointer-coarse:h-11",
            attention ? "border-stamp text-stamp" : "border-border text-muted-foreground",
            open && "bg-muted",
          )}
        >
          <Icon aria-hidden className="size-4 shrink-0" />
          {title}
          <span className="font-semibold tabular-nums" data-testid="today-count">
            {count}
          </span>
          <IconChevronDown aria-hidden className={cn("size-3.5", open && "rotate-180")} />
        </button>
      </h3>
      <div id={regionId} hidden={!open} className="order-last w-full space-y-2 py-1">
        {open && children}
      </div>
    </section>
  );
}

export function TodayRowList({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div
      className="overflow-hidden rounded-lg border border-border bg-card divide-y divide-dashed divide-border"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

export function TodayEmptyLine({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
