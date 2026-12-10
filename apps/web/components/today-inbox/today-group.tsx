"use client";

import type { ReactNode } from "react";

export function TodayGroup({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count: number;
  children: ReactNode;
}) {
  const headingId = `today-group-${id}-heading`;
  return (
    <section aria-labelledby={headingId} data-testid={`today-group-${id}`} className="space-y-2">
      <h2 id={headingId} className="flex items-baseline gap-2 text-sm font-semibold">
        {title}
        <span className="font-normal tabular-nums text-muted-foreground" data-testid="today-count">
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
      className="overflow-hidden rounded-lg border border-border bg-card divide-y divide-border"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

export function TodayEmptyLine({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
