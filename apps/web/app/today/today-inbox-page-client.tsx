"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { NEEDS_YOU_INBOX_HREF } from "@/lib/navigation/needs-you-inbox-destination";
import { IconInbox, IconHistory } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import Link from "@/components/routing/app-link";
import { CHANGE_HISTORY_HREF } from "@/lib/links";
import { PageShell } from "@/components/page-shell";
import { WorkspaceDefaultsButton } from "@/components/in-place-config/workspace-defaults-overlay";
import { useAppStore } from "@/components/state-provider";
import { TodayComposer } from "@/components/today-inbox/today-composer";
import { useTodayDraft } from "@/hooks/domains/today-inbox/use-today-draft";
import { TodayEmptyLine, TodayGroup, TodayRowList } from "@/components/today-inbox/today-group";
import { TodayNeedsYou } from "@/components/today-inbox/today-needs-you";
import { TodayStarters } from "@/components/today-inbox/today-starters";
import { TodayTaskRow } from "@/components/today-inbox/today-task-row";
import { useTodayTasks } from "@/hooks/domains/today-inbox/use-today-tasks";
import { useNow } from "@/hooks/use-now";
import {
  useLoadOpenAssistantHolds,
  useOpenAssistantHolds,
} from "@/hooks/domains/assistant-holds/use-assistant-holds";
import { selectAttentionCount } from "@/lib/needs-you-inbox/attention-count";
import { groupTodayTasks } from "@/lib/today-inbox/group-today-tasks";
import type { Task } from "@/lib/types/http";

function TodayDoneGroup({ today, earlier }: { today: Task[]; earlier: Task[] }) {
  const { t } = useTranslation();
  const [showEarlier, setShowEarlier] = useState(false);
  const rows = showEarlier ? [...today, ...earlier] : today;
  return (
    <TodayGroup id="done" title={t("today:done")} count={today.length}>
      {rows.length > 0 ? (
        <TodayRowList>
          {rows.map((task) => (
            <TodayTaskRow key={task.id} task={task} showOutcome />
          ))}
        </TodayRowList>
      ) : (
        <TodayEmptyLine>{t("today:nothingDone")}</TodayEmptyLine>
      )}
      {earlier.length > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="cursor-pointer px-2 text-muted-foreground max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
          onClick={() => setShowEarlier((current) => !current)}
          aria-expanded={showEarlier}
          data-testid="today-show-earlier"
        >
          {showEarlier ? t("today:hideEarlier") : t("today:showEarlier", { count: earlier.length })}
        </Button>
      )}
    </TodayGroup>
  );
}

function TodayRunningGroup({ tasks }: { tasks: Task[] }) {
  const { t } = useTranslation();
  return (
    <TodayGroup id="running" title={t("today:running")} count={tasks.length}>
      {tasks.length > 0 ? (
        <TodayRowList>
          {tasks.map((task) => (
            <TodayTaskRow key={task.id} task={task} />
          ))}
        </TodayRowList>
      ) : (
        <TodayEmptyLine>{t("today:nothingRunning")}</TodayEmptyLine>
      )}
    </TodayGroup>
  );
}

function InboxLink() {
  const { t } = useTranslation();
  if (!useFeature("needsYouInbox")) return null;
  return (
    <Link
      href={NEEDS_YOU_INBOX_HREF}
      data-testid="today-inbox-link"
      title={t("sidebar:inbox")}
      aria-label={t("sidebar:inbox")}
      className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 max-md:size-11 pointer-coarse:size-11"
    >
      <IconInbox className="size-4" aria-hidden="true" />
    </Link>
  );
}

function ChangeHistoryLink() {
  const { t } = useTranslation();
  return (
    <Link
      href={CHANGE_HISTORY_HREF}
      className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 max-md:size-11 max-md:justify-center max-md:px-0"
      aria-label={t("today:changeHistory")}
      data-testid="today-change-history-link"
    >
      <IconHistory className="size-4" aria-hidden="true" />
      <span className="max-md:sr-only">{t("today:changeHistory")}</span>
    </Link>
  );
}

function TodayLoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex items-center gap-3 text-sm text-muted-foreground">
      {t("today:loadFailed")}
      <Button variant="outline" size="sm" className="cursor-pointer" onClick={onRetry}>
        {t("today:retry")}
      </Button>
    </div>
  );
}

export function TodayInboxPageClient() {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  const [goal, setGoal] = useTodayDraft(workspaceId);
  const attentionCount = useAppStore(selectAttentionCount);
  useLoadOpenAssistantHolds(workspaceId);
  const openHolds = useOpenAssistantHolds(workspaceId).length;
  const { state, retry } = useTodayTasks(workspaceId);
  const now = useNow(30_000);
  const groups = useMemo(() => groupTodayTasks(state.tasks, now), [state.tasks, now]);
  const emptyWorkspace =
    state.status === "ready" && state.tasks.length === 0 && attentionCount + openHolds === 0;

  const pickStarter = (prompt: string) => {
    setGoal(prompt);
    composerRef.current?.focus();
  };

  return (
    <PageShell
      title={t("today:title")}
      scroll="none"
      actions={
        <>
          <InboxLink />
          <WorkspaceDefaultsButton />
          <ChangeHistoryLink />
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col" data-testid="today-inbox">
        <div
          ref={scrollRef}
          className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 @min-[64rem]:max-w-7xl px-4 py-6 md:px-6">
            {workspaceId && emptyWorkspace ? (
              <TodayStarters workspaceId={workspaceId} onPick={pickStarter} />
            ) : (
              <div className="grid grid-cols-1 gap-8 @min-[64rem]:grid-cols-[minmax(0,1fr)_360px]">
                <div className="min-w-0 space-y-4">
                  <TodayNeedsYou allocationRef={scrollRef} tasks={state.tasks} />
                  {state.status === "error" && <TodayLoadError onRetry={retry} />}
                </div>
                <div className="min-w-0 space-y-8">
                  <TodayDoneGroup today={groups.doneToday} earlier={groups.doneEarlier} />
                  <TodayRunningGroup tasks={groups.running} />
                </div>
              </div>
            )}
          </div>
        </div>
        {workspaceId && (
          <div className="shrink-0 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
            <div className="mx-auto w-full max-w-3xl">
              <TodayComposer
                workspaceId={workspaceId}
                value={goal}
                onChange={setGoal}
                inputRef={composerRef}
              />
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}
