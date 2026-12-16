"use client";

import { useMemo, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useAssistantPresentation } from "@/components/assistant/assistant-panel-host";
import { useAppStore } from "@/components/state-provider";
import type { Task } from "@/lib/types/http";
import { TodayTaskRow } from "./today-task-row";
import { ConfirmationCard } from "@/components/assistant-holds/confirmation-card";
import { PRAttentionStatusBlock } from "@/components/needs-you-inbox/pr-attention-section";
import { PRAttentionRow } from "@/components/needs-you-inbox/pr-attention-row";
import { FailedInboxRow } from "@/components/needs-you-inbox/failed-inbox-row";
import { NeedsYouInboxRowWithLateAnswer } from "@/components/needs-you-inbox/needs-you-inbox-row-with-late-answer";
import { useOpenAssistantHolds } from "@/hooks/domains/assistant-holds/use-assistant-holds";
import { selectPRAttention } from "@/lib/needs-you-inbox/attention-count";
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
      return <Decision item={item} />;
    case "failed":
      return <FailedInboxRow row={item.row} />;
    case "pr":
      return <PRAttentionRow task={item.task} />;
  }
}

export function useNeedsYouItems(workspaceId: string | null, tasks: Task[]) {
  const bundles = useAppStore(selectNeedsYouInboxBundles);
  const failedRows = useAppStore(selectFailedInboxRows);
  const prTasks = useAppStore((state) => selectPRAttention(state).tasks);
  const holds = useOpenAssistantHolds(workspaceId);
  return useMemo(
    () => mergeNeedsYou({ bundles, holds, failedRows, prTasks, tasks }),
    [bundles, holds, failedRows, prTasks, tasks],
  );
}

function Decision({ item }: { item: Extract<NeedsYouItem, { kind: "hold" }> }) {
  const { t } = useTranslation();
  const host = useAssistantPresentation();
  const inPanel = useAppStore(
    (s) => s.quickChat.isOpen && s.quickChat.activeSessionId === item.hold.session_id,
  );
  if (host?.active !== "chat" || !host.slot || !inPanel)
    return <ConfirmationCard hold={item.hold} embedded />;
  return (
    <button
      type="button"
      className="w-full cursor-pointer px-4 py-3 text-left text-sm font-semibold hover:underline"
      onClick={() => document.getElementById("assistant-hold-" + item.hold.id)?.focus()}
    >
      {t("today:reviewInAssistant")}
    </button>
  );
}

/**
 * Everything waiting on the user in one list, oldest first: questions, held
 * assistant actions, failed tasks, and pull requests that need attention.
 */
export function TodayNeedsYou({
  allocationRef,
  items,
}: {
  allocationRef: RefObject<HTMLElement | null>;
  items: NeedsYouItem[];
}) {
  const { t } = useTranslation();
  const count = items.length;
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
