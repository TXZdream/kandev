"use client";

import { IconBolt, IconAlertCircle, IconCircleCheck, IconLoader2 } from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import { type ReactNode } from "react";

export const groupIcons = {
  automations: IconBolt,
  "needs-you": IconAlertCircle,
  done: IconCircleCheck,
  running: IconLoader2,
};

export function TodayGroup({
  id,
  title,
  count,
  children,
}: {
  id: keyof typeof groupIcons;
  title: string;
  count: number | string | null;
  children: ReactNode;
}) {
  const Icon = groupIcons[id];
  const headingId = `today-group-${id}-heading`;
  const attention = id === "needs-you" && !!count;
  return (
    <section
      aria-labelledby={headingId}
      id={"today-content-" + id}
      tabIndex={-1}
      data-testid={"today-group-" + id}
      className="min-w-0 scroll-mt-4 rounded-xl border bg-card p-4 shadow-xs focus-visible:ring-2 focus-visible:ring-ring"
    >
      <h2 id={headingId} className="mb-3 flex items-center gap-2 text-base font-semibold">
        <Icon
          aria-hidden
          className={cn("size-5", attention ? "text-stamp" : "text-muted-foreground")}
        />
        {title}
        {count !== null && (
          <span
            className={cn(
              "ml-auto rounded-full px-2 py-0.5 text-xs tabular-nums",
              attention ? "bg-stamp/10 text-stamp" : "bg-muted text-muted-foreground",
            )}
            data-testid="today-count"
          >
            {count}
          </span>
        )}
      </h2>
      <div className="space-y-2">{children}</div>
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
