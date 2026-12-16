"use client";

import { useEffect, useMemo } from "react";
import { useTodaySources } from "./use-today-sources";
import { useAppStore } from "@/components/state-provider";
import { useOfficeModeState } from "@/hooks/use-in-office";
import { useFailedInboxController } from "@/hooks/domains/failed-inbox/use-failed-inbox-controller";
import { useLoadOpenAssistantHolds } from "@/hooks/domains/assistant-holds/use-assistant-holds";
import { useTodayRead } from "@/hooks/domains/today-inbox/use-today-read";
import { readAttentionIds } from "@/lib/api/domains/today-inbox-api";
import { NEEDS_YOU_INBOX_HREF } from "@/lib/navigation/needs-you-inbox-destination";
import { usePathname } from "@/lib/routing/client-router";
import { todayBadgeCount } from "@/lib/today-inbox/merge-needs-you";

function FailedRefresh() {
  useFailedInboxController("failed");
  return null;
}

function TodayBadge({ workspaceId }: { workspaceId: string }) {
  const pathname = usePathname();
  const { bundles, failedRows, holds, prTasks, attention } = useTodaySources(workspaceId);
  const { rows } = useTodayRead(workspaceId, readAttentionIds);
  const count = useMemo(
    () => todayBadgeCount(attention, { bundles, failedRows, holds, prTasks }, rows),
    [attention, bundles, failedRows, holds, prTasks, rows],
  );
  const setCount = useAppStore((s) => s.setTodayCount);
  useEffect(() => {
    setCount(workspaceId, count);
  }, [workspaceId, count, setCount]);
  useEffect(() => () => setCount(workspaceId, null), [workspaceId, setCount]);
  return pathname === NEEDS_YOU_INBOX_HREF ? null : <FailedRefresh />;
}

export function TodayBadgeBridge() {
  const workspaceId = useAppStore((s) => s.workspaces.activeId);
  const mode = useOfficeModeState();
  useLoadOpenAssistantHolds(workspaceId);
  return mode === "kanban" && workspaceId ? <TodayBadge workspaceId={workspaceId} /> : null;
}
