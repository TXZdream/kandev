"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { NEEDS_YOU_INBOX_HREF } from "@/lib/navigation/needs-you-inbox-destination";
import { IconSparkles, IconInbox, IconHistory } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import Link from "@/components/routing/app-link";
import { CHANGE_HISTORY_HREF } from "@/lib/links";
import { PageShell } from "@/components/page-shell";
import { WorkspaceDefaultsButton } from "@/components/in-place-config/workspace-defaults-overlay";
import { useAppStore } from "@/components/state-provider";
import { useQuickChatLauncher } from "@/hooks/use-quick-chat-launcher";
import { TodayAutomations, useTodayAutomations } from "@/components/today-inbox/today-automations";
import {
  groupIcons,
  TodayEmptyLine,
  TodayGroup,
  TodayRowList,
} from "@/components/today-inbox/today-group";
import {
  TodayNeedsYou,
  useTodayAttentionCount,
  useNeedsYouItems,
} from "@/components/today-inbox/today-needs-you";
import { TodayTaskRow } from "@/components/today-inbox/today-task-row";
import { useTodayTasks } from "@/hooks/domains/today-inbox/use-today-tasks";
import { useNow } from "@/hooks/use-now";
import { groupTodayTasks } from "@/lib/today-inbox/group-today-tasks";
import type { Task } from "@/lib/types/http";

function TodayDoneGroup({ today, earlier }: { today: Task[]; earlier: Task[] }) {
  const { t } = useTranslation();
  const [showEarlier, setShowEarlier] = useState(false);
  const rows = showEarlier ? [...today, ...earlier] : today;
  return (
    <TodayGroup id="done" title={t("today:done24")} count={today.length}>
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

type Metric = { id: keyof typeof groupIcons; title: string; count: number | string | null };
function Summary({
  metrics,
  onSelect,
}: {
  metrics: Metric[];
  onSelect: (id: Metric["id"]) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 @min-[680px]:grid-cols-4">
      {metrics.map(({ id, title, count }) => {
        const Icon = groupIcons[id];
        const urgent = count && (id === "needs-you" || id === "automations");
        return (
          <button
            key={id}
            type="button"
            data-testid={"today-toggle-" + id}
            onClick={() => onSelect(id)}
            className="flex cursor-pointer flex-col justify-between gap-2 rounded-xl border bg-card p-4 @max-[360px]:px-2 text-left shadow-xs hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex w-full items-center justify-between gap-1 text-sm font-medium text-muted-foreground">
              {title}
              <Icon
                aria-hidden
                className={urgent ? "size-5 shrink-0 text-stamp" : "size-5 shrink-0"}
              />
            </span>
            <span className="text-3xl font-semibold tabular-nums">{count ?? "…"}</span>
          </button>
        );
      })}
    </div>
  );
}
function TodayDashboard({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const { state, retry } = useTodayTasks(workspaceId);
  const now = useNow(30_000);
  const groups = useMemo(() => groupTodayTasks(state.tasks, now), [state.tasks, now]);
  const items = useNeedsYouItems(workspaceId, state.tasks);
  const automations = useTodayAutomations(workspaceId);
  const ready = state.status === "ready";
  const attentionCount = useTodayAttentionCount(items.length, ready);
  function select(id: Metric["id"]) {
    if (id === "automations") automations.filter(true);
    const target = document.getElementById("today-content-" + id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }
  return (
    <div
      ref={scrollRef}
      data-testid="today-dashboard"
      className="@container min-h-0 flex-1 overflow-y-auto bg-muted/20"
    >
      <div className="mx-auto max-w-6xl space-y-5 p-4 @min-[680px]:p-6">
        <Summary
          onSelect={select}
          metrics={[
            { id: "needs-you", title: t("today:needsYou"), count: attentionCount },
            {
              id: "running",
              title: t("today:running"),
              count: ready ? groups.running.length : null,
            },
            { id: "done", title: t("today:done24"), count: ready ? groups.doneToday.length : null },
            { id: "automations", title: t("today:automationFailures"), count: automations.count },
          ]}
        />
        {state.status === "error" && <TodayLoadError onRetry={retry} />}
        <div className="grid gap-5 @min-[820px]:grid-cols-[3fr_2fr]">
          <div className="min-w-0 space-y-5">
            {ready || items.length > 0 ? (
              <TodayNeedsYou count={attentionCount} items={items} allocationRef={scrollRef} />
            ) : (
              state.status === "loading" && (
                <div className="h-28 rounded-xl bg-muted motion-safe:animate-pulse" />
              )
            )}
            {ready && <TodayRunningGroup tasks={groups.running} />}
          </div>
          <div className="min-w-0 space-y-5">
            <TodayAutomations data={automations} />
            {ready && <TodayDoneGroup today={groups.doneToday} earlier={groups.doneEarlier} />}
          </div>
        </div>
      </div>
    </div>
  );
}

export function TodayInboxPageClient() {
  const { t } = useTranslation();
  const workspaceId = useAppStore((s) => s.workspaces.activeId);
  const launch = useQuickChatLauncher(workspaceId);
  return (
    <div className="@container/today flex min-h-0 min-w-0 flex-1 flex-col">
      <PageShell
        title={t("today:title")}
        scroll="none"
        className="@max-[360px]/today:px-1 @max-[360px]/today:gap-1"
        actionsClassName="@max-[360px]/today:gap-0 @max-[690px]/today:[&_span]:sr-only"
        actions={
          <>
            <InboxLink />
            <WorkspaceDefaultsButton />
            <ChangeHistoryLink />
            <Button
              data-testid="today-assistant"
              aria-label={t("common:commandQuickChat")}
              className="cursor-pointer max-md:size-11 max-md:p-0"
              onClick={launch}
              disabled={!workspaceId}
            >
              <IconSparkles aria-hidden className="size-4" />
              <span className="max-md:sr-only">{t("common:commandQuickChat")}</span>
            </Button>
          </>
        }
      >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="today-inbox">
          {workspaceId && <TodayDashboard key={workspaceId} workspaceId={workspaceId} />}
        </div>
      </PageShell>
    </div>
  );
}
