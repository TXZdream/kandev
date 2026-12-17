"use client";

import { useContext } from "react";
import { InTaskPanel } from "@/components/task/task-conversation-context";
import { linkToTaskOverview } from "@/lib/links";
import { IconChevronLeft } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import Link from "@/components/routing/app-link";
import { Button } from "@kandev/ui/button";
import { AppNavSheet } from "@/components/navigation/app-nav-sheet";
import { TaskTopBarActionsMenu } from "@/components/task/task-top-bar-actions-menu";
import {
  TaskTopBarPluginActions,
  useHasTaskTopBarPluginActions,
} from "@/components/task/task-top-bar-plugin-actions";
import { useTaskActionsMenuBoardRow } from "@/components/task/task-page-content-helpers";
import { MobileSessionsPicker } from "@/components/task/mobile/mobile-sessions-section";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { useTaskSessions } from "@/hooks/use-task-sessions";
import type { Task } from "@/lib/types/http";
import type { TaskOutcomeState } from "@/lib/task-thread/outcome-state";
import { cn } from "@/lib/utils";
import { TaskThreadOutcome } from "./task-thread-outcome";
import { TaskThreadPanelsMenu } from "./task-thread-panels";
import { TaskThreadTitle } from "./task-thread-title";

export type TaskThreadView = "conversation" | "details";

const TOUCH = "max-md:min-h-11 pointer-coarse:min-h-11";

function TaskThreadViewSwitch({
  view,
  onViewChange,
  isMobile,
}: {
  view: TaskThreadView;
  onViewChange: (next: TaskThreadView) => void;
  isMobile: boolean;
}) {
  const { t } = useTranslation("task");
  if (isMobile) {
    const nextView: TaskThreadView = view === "details" ? "conversation" : "details";
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onViewChange(nextView)}
        aria-pressed={view === "details"}
        data-testid="task-thread-view-toggle"
        className={`h-7 shrink-0 cursor-pointer px-2.5 text-xs motion-reduce:transition-none ${TOUCH}`}
      >
        {view === "details" ? t("conversation") : t("details")}
      </Button>
    );
  }
  return (
    <div
      role="tablist"
      aria-label={t("taskDetails")}
      data-testid="task-thread-view-switch"
      className="inline-flex shrink-0 items-center rounded-md border border-border/70 bg-muted/40 p-0.5"
    >
      {(["conversation", "details"] as const).map((option) => {
        const active = view === option;
        return (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={`task-thread-tab-${option}`}
            onClick={() => onViewChange(option)}
            className={cn(
              "h-6 cursor-pointer rounded-sm px-2.5 text-xs font-medium transition-colors motion-reduce:transition-none outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
              active
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option === "conversation" ? t("conversation") : t("details")}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Single-row compact Task Thread header: back link, editable title with outcome
 * indicator, in-place Conversation | Details switch, one session picker, and
 * overflow/panels menus.
 */
export function TaskThreadHeader({
  task,
  sessionId,
  outcome,
  isPassthrough,
  view,
  onViewChange,
}: {
  task: Task;
  sessionId: string | null;
  outcome: TaskOutcomeState;
  isPassthrough: boolean;
  view: TaskThreadView;
  onViewChange: (next: TaskThreadView) => void;
}) {
  const { t } = useTranslation();
  const { isMobile } = useResponsiveBreakpoint();
  const inPanel = useContext(InTaskPanel);
  const boardRow = useTaskActionsMenuBoardRow(task);
  const isArchived = task.archived_at != null;
  const sessionCount = useTaskSessions(task.id).sessions.length;
  const hasPluginActions = useHasTaskTopBarPluginActions() && !isArchived;
  const pluginActions = hasPluginActions ? (
    <TaskTopBarPluginActions
      sessionId={sessionId}
      taskId={task.id}
      taskTitle={task.title}
      workspaceId={task.workspace_id}
      presentation={isMobile ? "mobile" : "desktop"}
    />
  ) : undefined;

  return (
    <header
      className="shrink-0 border-b border-border/70 px-3 py-1.5 md:px-6"
      data-testid="task-thread-header"
    >
      <div className="flex min-w-0 items-center gap-2">
        {!inPanel && (
          <Link
            href={linkToTaskOverview({ workspaceId: task.workspace_id })}
            className={`-ml-1 inline-flex shrink-0 items-center gap-0.5 rounded-sm px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 ${TOUCH}`}
            data-testid="task-thread-back"
          >
            <IconChevronLeft className="size-4" aria-hidden="true" />
            <span className="max-md:sr-only">{t("today:title")}</span>
          </Link>
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="min-w-0 flex-1">
            <TaskThreadTitle task={task} />
          </div>
          {!isMobile && !inPanel && (
            <div className="shrink-0">
              <TaskThreadOutcome state={outcome} />
            </div>
          )}
        </div>
        <TaskThreadViewSwitch view={view} onViewChange={onViewChange} isMobile={isMobile} />
        {!isMobile && sessionCount > 0 && (
          <MobileSessionsPicker taskId={task.id} sessionId={sessionId} compact />
        )}
        {!isMobile && pluginActions && (
          <div className="inline-flex shrink-0 items-center gap-1 empty:hidden [&_button:not([data-slot=surface-action])]:h-7 [&_button:not([data-slot=surface-action])]:text-xs">
            {pluginActions}
          </div>
        )}
        <TaskThreadPanelsMenu
          taskId={task.id}
          workspaceId={task.workspace_id}
          sessionId={sessionId}
          isPassthrough={isPassthrough}
        />
        <TaskTopBarActionsMenu
          taskId={task.id}
          taskTitle={task.title}
          boardRow={boardRow}
          workspaceId={task.workspace_id}
          isArchived={isArchived}
          subjectWorkflowStepId={task.workflow_step_id}
        />
        {isMobile && !inPanel && <AppNavSheet pluginActions={pluginActions} />}
      </div>
      {isMobile && (
        <div className={sessionCount > 1 ? "mt-1" : "hidden"}>
          <MobileSessionsPicker taskId={task.id} sessionId={sessionId} fullWidth />
        </div>
      )}
    </header>
  );
}
