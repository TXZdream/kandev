"use client";

import { linkToTaskOverview } from "@/lib/links";
import { IconChevronLeft } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import Link from "@/components/routing/app-link";
import { AppNavSheet } from "@/components/navigation/app-nav-sheet";
import { MRStatusChip } from "@/components/gitlab/mr-status-chip";
import { TaskTopBarActionsMenu } from "@/components/task/task-top-bar-actions-menu";
import {
  TaskTopBarPluginActions,
  useHasTaskTopBarPluginActions,
} from "@/components/task/task-top-bar-plugin-actions";
import { useTaskActionsMenuBoardRow } from "@/components/task/task-page-content-helpers";
import { WorkflowStepper } from "@/components/task/workflow-stepper";
import { MobileSessionsPicker } from "@/components/task/mobile/mobile-sessions-section";
import { useWorkflowStepsById } from "@/hooks/domains/kanban/use-workflow-steps-by-id";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { useTaskSessions } from "@/hooks/use-task-sessions";
import { useTaskOutcomes } from "@/hooks/domains/today-inbox/use-task-outcomes";
import type { Task } from "@/lib/types/http";
import { EditStagesButton } from "@/components/in-place-config/edit-stages-button";
import { TaskThreadCodeHostNote, TaskThreadPRStatus } from "./task-thread-code-host";
import { TaskThreadOutcome } from "./task-thread-outcome";
import { TaskThreadPanelsMenu } from "./task-thread-panels";
import { TaskThreadTitle } from "./task-thread-title";
import type { TaskOutcomeState } from "@/lib/task-thread/outcome-state";

const TOUCH = "max-md:min-h-11 [@media(pointer:coarse)]:min-h-11";

/**
 * The task's header: where it stands (outcome), what it is (title), where it
 * is in the workflow (stage), and the few actions that are not conversation.
 */
export function TaskThreadHeader({
  task,
  sessionId,
  outcome,
  isPassthrough,
  onMoveStart,
  onMoveError,
}: {
  task: Task;
  sessionId: string | null;
  outcome: TaskOutcomeState;
  isPassthrough: boolean;
  onMoveStart: () => void;
  onMoveError: (error: unknown) => void;
}) {
  const { t } = useTranslation();
  const { isMobile } = useResponsiveBreakpoint();
  const boardRow = useTaskActionsMenuBoardRow(task);
  const isArchived = task.archived_at != null;
  const summary = useTaskOutcomes([task])[task.id];
  // Before the first session the composer starts one; there is nothing to switch.
  const hasSessions = useTaskSessions(task.id).sessions.length > 0;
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
      className="shrink-0 border-b border-border/70 px-3 py-2 md:px-6"
      data-testid="task-thread-header"
    >
      <div className="flex min-w-0 items-center gap-2 max-md:flex-wrap">
        <Link
          href={linkToTaskOverview({ workspaceId: task.workspace_id })}
          className={`-ml-1 inline-flex shrink-0 items-center gap-0.5 rounded-sm px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 ${TOUCH}`}
          data-testid="task-thread-back"
        >
          <IconChevronLeft className="size-4" aria-hidden="true" />
          <span className="max-md:sr-only">{t("today:title")}</span>
        </Link>
        <div className="min-w-0 flex-1">
          <TaskThreadOutcome state={outcome} />
          <TaskThreadTitle task={task} />
          {summary && (
            <p
              className="max-w-[72ch] truncate text-xs text-muted-foreground"
              data-testid="task-thread-summary"
            >
              {summary}
            </p>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-2 empty:hidden max-md:order-last max-md:basis-full">
          <TaskThreadCodeHostNote task={task} sessionId={sessionId} />
          <TaskThreadPRStatus taskId={task.id} />
          <MRStatusChip taskId={task.id} />
        </div>
        {hasSessions && <MobileSessionsPicker taskId={task.id} sessionId={sessionId} compact />}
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
        {isMobile && <AppNavSheet pluginActions={pluginActions} />}
      </div>
      <TaskThreadStage task={task} onMoveStart={onMoveStart} onMoveError={onMoveError} />
    </header>
  );
}

/** Where the task is in its workflow. */
function TaskThreadStage({
  task,
  onMoveStart,
  onMoveError,
}: {
  task: Task;
  onMoveStart: () => void;
  onMoveError: (error: unknown) => void;
}) {
  const steps = useWorkflowStepsById(task.workflow_id);
  if (steps.length === 0) return null;
  return (
    <div className="mt-1 flex min-w-0 items-center gap-1" data-testid="task-thread-stage">
      <div className="min-w-0 flex-1">
        <WorkflowStepper
          steps={steps}
          currentStepId={task.workflow_step_id ?? null}
          taskId={task.id}
          workflowId={task.workflow_id ?? null}
          taskState={task.state}
          isArchived={task.archived_at != null}
          onMoveStart={onMoveStart}
          onMoveError={onMoveError}
        />
      </div>
      <EditStagesButton workflowId={task.workflow_id} testId="task-thread-edit-stages" />
    </div>
  );
}
