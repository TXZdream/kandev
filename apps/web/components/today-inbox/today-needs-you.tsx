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
import { useTodaySources } from "./use-today-sources";
import {
  selectPRAttention,
  selectTodayAttentionStatus,
  formatAttentionCountLabel,
} from "@/lib/needs-you-inbox/attention-count";
import {
  selectNeedsYouInboxStatus,
  selectNeedsYouInboxHasMore,
} from "@/lib/state/slices/needs-you-inbox/selectors";
import {
  selectFailedInboxStatus,
  selectFailedInboxTruncated,
} from "@/lib/state/slices/failed-inbox/selectors";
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

export function useNeedsYouItems(workspaceId: string, tasks: Task[]) {
  const { bundles, holds, failedRows, prTasks } = useTodaySources(workspaceId);
  return useMemo(
    () => mergeNeedsYou({ bundles, holds, failedRows, prTasks, tasks }),
    [bundles, holds, failedRows, prTasks, tasks],
  );
}

export function useTodayAttentionCount(total: number, ready: boolean) {
  const status = useAppStore(selectTodayAttentionStatus);
  if (!ready || status === "loading") return total ? total + "+" : null;
  if (status === "incomplete" || status === "truncated")
    return formatAttentionCountLabel(total, status === "incomplete", true) ?? "!";
  return total;
}

function InboxStatus() {
  const { t } = useTranslation();
  const pr = useAppStore(selectPRAttention);
  const loading = useAppStore(selectTodayAttentionStatus) === "loading";
  const questions = useAppStore(selectNeedsYouInboxStatus);
  const failed = useAppStore(selectFailedInboxStatus);
  const moreQuestions = useAppStore(selectNeedsYouInboxHasMore);
  const moreFailures = useAppStore(selectFailedInboxTruncated);
  const retry = useAppStore((s) => s.requestNeedsYouInboxRetry);
  return (
    <>
      {loading && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("common:loading")}
        </p>
      )}
      {(pr.status === "ready" || pr.status === "error") && <PRAttentionStatusBlock />}
      {questions === "error" && (
        <p role="alert" className="text-sm">
          {t("needsYouInbox:errorDescription")}{" "}
          <button
            type="button"
            className="min-h-11 cursor-pointer underline"
            onClick={() => retry()}
          >
            {t("needsYouInbox:retry")}
          </button>
        </p>
      )}
      {failed === "error" && (
        <p role="alert" className="text-sm">
          {t("failedInbox:errorDescription")}
        </p>
      )}
      {moreQuestions && <p className="text-sm">{t("needsYouInbox:truncatedNotice")}</p>}
      {moreFailures && <p className="text-sm">{t("failedInbox:truncatedNotice")}</p>}
    </>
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
  count,
  items,
}: {
  allocationRef: RefObject<HTMLElement | null>;
  count: number | string | null;
  items: NeedsYouItem[];
}) {
  const { t } = useTranslation();
  const enabled = useAppStore((s) => s.features.needsYouInbox);
  return (
    <TodayGroup id="needs-you" title={t("today:needsYou")} count={count}>
      {enabled && <InboxStatus />}
      {items.length > 0 && (
        <div className="grid grid-cols-1 gap-3" data-testid="today-needs-you-list">
          {items.map((item) => (
            <div key={item.key} className={`min-w-0 rounded-lg ${slipClasses[item.kind]}`}>
              <NeedsYouRow item={item} allocationRef={allocationRef} />
            </div>
          ))}
        </div>
      )}

      {count === 0 && <TodayEmptyLine>{t("today:nothingNeedsYou")}</TodayEmptyLine>}
    </TodayGroup>
  );
}
