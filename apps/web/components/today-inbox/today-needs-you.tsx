"use client";

import { useEffect, useMemo, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/components/state-provider";
import type { Task } from "@/lib/types/http";
import { TodayTaskRow } from "./today-task-row";
import { ConfirmationCard } from "@/components/assistant-holds/confirmation-card";
import { PRAttentionStatusBlock } from "@/components/needs-you-inbox/pr-attention-section";
import { PRAttentionRow } from "@/components/needs-you-inbox/pr-attention-row";
import { FailedInboxRow } from "@/components/needs-you-inbox/failed-inbox-row";
import { NeedsYouInboxRowWithLateAnswer } from "@/components/needs-you-inbox/needs-you-inbox-row-with-late-answer";
import { useFailedInboxController } from "@/hooks/domains/failed-inbox/use-failed-inbox-controller";
import { useOpenAssistantHolds } from "@/hooks/domains/assistant-holds/use-assistant-holds";
import { selectAttentionCount, selectPRAttention } from "@/lib/needs-you-inbox/attention-count";
import { selectNeedsYouInboxBundles } from "@/lib/state/slices/needs-you-inbox/selectors";
import { selectFailedInboxRows } from "@/lib/state/slices/failed-inbox/selectors";
import { mergeNeedsYou, type NeedsYouItem } from "@/lib/today-inbox/merge-needs-you";
import { TodayEmptyLine, TodayGroup } from "./today-group";

const slipClasses = {
  task: "bg-slip-question text-slip-question-foreground [--muted-foreground:var(--slip-question-foreground)]",
  clarification:
    "bg-slip-question text-slip-question-foreground [--muted-foreground:var(--slip-question-foreground)]",
  pr: "bg-slip-ready text-slip-ready-foreground [--muted-foreground:var(--slip-ready-foreground)]",
  hold: "border-2 border-ink-rule bg-card",
  failed: "border border-border bg-card",
};

function NeedsYouRow({
  item,
  allocationRef,
}: {
  item: NeedsYouItem;
  allocationRef: RefObject<HTMLElement | null>;
}) {
  switch (item.kind) {
    case "task":
      return <TodayTaskRow task={item.task} attention />;
    case "clarification":
      return <NeedsYouInboxRowWithLateAnswer bundle={item.bundle} allocationRef={allocationRef} />;
    case "hold":
      return <ConfirmationCard hold={item.hold} embedded />;
    case "failed":
      return <FailedInboxRow row={item.row} />;
    case "pr":
      return <PRAttentionRow task={item.task} />;
  }
}

function useNeedsYouItems(workspaceId: string | null, tasks: Task[]) {
  useFailedInboxController("failed");
  const bundles = useAppStore(selectNeedsYouInboxBundles);
  const failedRows = useAppStore(selectFailedInboxRows);
  const prTasks = useAppStore((state) => selectPRAttention(state).tasks);
  const holds = useOpenAssistantHolds(workspaceId);
  const attentionCount = useAppStore(selectAttentionCount);
  const items = useMemo(
    () => mergeNeedsYou({ bundles, holds, failedRows, prTasks, tasks }),
    [bundles, holds, failedRows, prTasks, tasks],
  );
  return {
    items,
    count:
      attentionCount +
      failedRows.length +
      holds.length +
      items.filter((item) => item.kind === "task").length,
  };
}

/**
 * Everything waiting on the user in one list, oldest first: questions, held
 * assistant actions, failed tasks, and pull requests that need attention.
 */
export function TodayNeedsYou({
  allocationRef,
  tasks,
}: {
  allocationRef: RefObject<HTMLElement | null>;
  tasks: Task[];
}) {
  const { t } = useTranslation();
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  const { items, count } = useNeedsYouItems(workspaceId, tasks);
  const setTodayCount = useAppStore((state) => state.setTodayCount);
  useEffect(() => {
    if (!workspaceId) return;
    setTodayCount(workspaceId, count);
    return () => setTodayCount(workspaceId, null);
  }, [workspaceId, count, setTodayCount]);

  return (
    <TodayGroup id="needs-you" title={t("today:needsYou")} count={count}>
      <PRAttentionStatusBlock>
        {items.length > 0 && (
          <div className="grid grid-cols-1 gap-3" data-testid="today-needs-you-list">
            {items.map((item) => (
              <div key={item.key} className={`min-w-0 rounded-lg ${slipClasses[item.kind]}`}>
                <NeedsYouRow item={item} allocationRef={allocationRef} />
              </div>
            ))}
          </div>
        )}
      </PRAttentionStatusBlock>
      {count === 0 && <TodayEmptyLine>{t("today:nothingNeedsYou")}</TodayEmptyLine>}
    </TodayGroup>
  );
}
