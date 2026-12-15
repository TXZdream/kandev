"use client";

import { IconAlertCircle, IconCircleCheck, IconLoader2 } from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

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
  return (
    <section aria-labelledby={headingId} data-testid={`today-group-${id}`} className="space-y-2">
      <h2 id={headingId} className="flex items-center gap-2 text-base font-bold">
        <Icon aria-hidden className="size-4 shrink-0" />
        {title}
        <span
          className={cn(
            "text-sm tabular-nums",
            id === "needs-you" && count > 0
              ? "-rotate-3 rounded-sm border-2 border-stamp px-1.5 text-stamp"
              : "font-normal text-muted-foreground",
          )}
          data-testid="today-count"
        >
          {count}
        </span>
      </h2>
      {children}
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
