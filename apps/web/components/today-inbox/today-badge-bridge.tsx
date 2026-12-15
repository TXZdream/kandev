"use client";

import { useEffect, useMemo } from "react";
import { useAppStore } from "@/components/state-provider";
import { useOfficeModeState } from "@/hooks/use-in-office";
import { useFailedInboxController } from "@/hooks/domains/failed-inbox/use-failed-inbox-controller";
import {
  useLoadOpenAssistantHolds,
  useOpenAssistantHolds,
} from "@/hooks/domains/assistant-holds/use-assistant-holds";
import { useTodayRead } from "@/hooks/domains/today-inbox/use-today-read";
import { readAttentionIds } from "@/lib/api/domains/today-inbox-api";
import { selectAttentionCount, selectPRAttention } from "@/lib/needs-you-inbox/attention-count";
import { NEEDS_YOU_INBOX_HREF } from "@/lib/navigation/needs-you-inbox-destination";
import { usePathname } from "@/lib/routing/client-router";
import { selectFailedInboxRows } from "@/lib/state/slices/failed-inbox/selectors";
import { selectNeedsYouInboxBundles } from "@/lib/state/slices/needs-you-inbox/selectors";
import { todayBadgeCount } from "@/lib/today-inbox/merge-needs-you";

function FailedRefresh() {
  useFailedInboxController("failed");
  return null;
}

function TodayBadge({ workspaceId }: { workspaceId: string }) {
  const pathname = usePathname();
  const bundles = useAppStore(selectNeedsYouInboxBundles);
  const failedRows = useAppStore(selectFailedInboxRows);
  const holds = useOpenAssistantHolds(workspaceId);
  const prTasks = useAppStore((state) => selectPRAttention(state).tasks);
  const attention = useAppStore(selectAttentionCount);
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
