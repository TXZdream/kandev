import { useMemo } from "react";
import {
  taskId as toTaskId,
  workflowId as toWorkflowId,
  workspaceId as toWorkspaceId,
  repositoryId as toRepositoryId,
  sessionId as toSessionId,
  type Repository,
  type Task,
} from "@/lib/types/http";
import type { KanbanState } from "@/lib/state/slices";
import { repositorySlug } from "@/lib/repository-slug";
import { parseTurnTimestamp } from "@/lib/state/slices/session/turn-actions";
import type { TaskActionsMenuBoardRow } from "@/hooks/use-task-actions-menu";
import { useAppStore } from "@/components/state-provider";
import { findTaskInSnapshots } from "@/lib/kanban/find-task";
import { selectSessionRecoveryError } from "@/lib/session-recovery-presentation";
import type { TaskStatusSummary } from "@/lib/types/task-status-summary";

export type TaskTopbarRepository = {
  displayName: string;
  fullName: string;
  provider: string;
  browserUrl: string | null;
};

export const CREATION_PENDING_SEARCH_PARAM = "creation";
export const CREATION_PENDING_SEARCH_VALUE = "pending";

export function shouldReservePageLevelMobileFeedbackOffset(params: {
  isMobile: boolean;
  hasTaskMoveError: boolean;
  hasEnsureSessionError: boolean;
  hasBootstrapRecoveryError: boolean;
  hasTaskReadRecovery?: boolean;
  hasComposerRecoveryOwner?: boolean;
  effectiveSessionId: string | null;
  isSessionPassthrough: boolean;
  hasResumptionError: boolean;
  hasResumptionNotice: boolean;
  hasStatusUnavailable: boolean;
}): boolean {
  const hasPageRecoveryFeedback = params.hasBootstrapRecoveryError
    ? Boolean(params.effectiveSessionId && params.isSessionPassthrough)
    : params.hasStatusUnavailable ||
      (!params.hasComposerRecoveryOwner &&
        (params.hasResumptionError || params.hasResumptionNotice));
  return (
    params.isMobile &&
    (params.hasTaskMoveError ||
      params.hasEnsureSessionError ||
      Boolean(params.hasTaskReadRecovery) ||
      hasPageRecoveryFeedback)
  );
}

export function resolveTaskPageBootstrapRecoveryError(
  statusSummary: TaskStatusSummary | null | undefined,
  sessionId: string | null,
  sessionMetadata: Record<string, unknown> | null | undefined,
) {
  return selectSessionRecoveryError(statusSummary?.active_error, sessionId, sessionMetadata);
}

/**
 * Resolve the task the detail view should render, layering the freshest of
 * three sources: the one-shot `fetchTask` details, the SSR/`initialTask`, and
 * the live kanban entry. The base (details/initial) carries fields the kanban
 * doesn't (repositories, timestamps); the kanban carries live board state.
 */
export function resolveEffectiveTask(
  taskDetails: Task | null,
  initialTask: Task | null,
  kanbanTask: KanbanState["tasks"][number] | null,
  effectiveTaskId: string | null,
): Task | null {
  const matchingTaskDetails = taskDetails?.id === effectiveTaskId ? taskDetails : null;
  const matchingInitialTask = initialTask?.id === effectiveTaskId ? initialTask : null;
  const baseTask = matchingTaskDetails ?? matchingInitialTask;

  if (!baseTask && !kanbanTask) return null;
  if (baseTask) return mergeBaseWithKanban(baseTask, kanbanTask);
  if (kanbanTask) return buildTaskFromKanban(kanbanTask);
  return null;
}

export function resolveLatestTaskProjection(
  taskId: string | null,
  activeTasks: KanbanState["tasks"],
  snapshots: Record<string, { tasks: KanbanState["tasks"] }>,
): KanbanState["tasks"][number] | null {
  if (!taskId) return null;
  const candidates = [activeTasks, ...Object.values(snapshots).map((snapshot) => snapshot.tasks)];
  let latestTask: KanbanState["tasks"][number] | null = null;
  let latestTimestamp: bigint | null = null;

  for (const tasks of candidates) {
    for (const task of tasks) {
      if (task.id !== taskId) continue;
      const updatedAt = parseTurnTimestamp(task.updatedAt ?? undefined);
      if (
        !latestTask ||
        (updatedAt !== null && (latestTimestamp === null || updatedAt > latestTimestamp))
      ) {
        latestTask = task;
        latestTimestamp = updatedAt;
      }
    }
  }

  return latestTask;
}

export function resolveWorkflowCurrentStepId(
  sessionStepId: string | null,
  taskStepId: string | null,
  workflowStepIds: readonly string[],
): string | null {
  // The resolved task step is freshest across sources. Only use the session
  // step as a fallback when it belongs to this workflow.
  if (taskStepId) return taskStepId;
  if (sessionStepId && workflowStepIds.includes(sessionStepId)) return sessionStepId;
  return null;
}

function hasNewerKanbanState(
  baseTask: Task,
  kanbanTimestamp: bigint,
  baseTimestamp: bigint | null,
): boolean {
  return Boolean(baseTask.archived_at && baseTimestamp !== null && kanbanTimestamp > baseTimestamp);
}

export function mergeBaseWithKanban(
  baseTask: Task,
  kanbanTask: KanbanState["tasks"][number] | null,
): Task {
  if (!kanbanTask) return baseTask;
  const kanbanTimestamp = parseTurnTimestamp(kanbanTask.updatedAt ?? undefined);
  const baseTimestamp = parseTurnTimestamp(baseTask.updated_at);
  if (kanbanTimestamp === null || (baseTimestamp !== null && kanbanTimestamp < baseTimestamp)) {
    return baseTask;
  }
  const hasCompletePlacement = Boolean(kanbanTask.workflowId && kanbanTask.workflowStepId);
  return {
    ...baseTask,
    title: kanbanTask.title ?? baseTask.title,
    description: kanbanTask.description ?? baseTask.description,
    workflow_id: hasCompletePlacement ? toWorkflowId(kanbanTask.workflowId) : baseTask.workflow_id,
    workflow_step_id: hasCompletePlacement ? kanbanTask.workflowStepId : baseTask.workflow_step_id,
    position: kanbanTask.position ?? baseTask.position,
    state: (kanbanTask.state as Task["state"] | undefined) ?? baseTask.state,
    repositories: baseTask.repositories,
    metadata: kanbanTask.metadata !== undefined ? kanbanTask.metadata : baseTask.metadata,
    archived_at: hasNewerKanbanState(baseTask, kanbanTimestamp, baseTimestamp)
      ? null
      : baseTask.archived_at,
  };
}

export function buildTaskFromKanban(kanbanTask: KanbanState["tasks"][number]): Task {
  return {
    id: toTaskId(kanbanTask.id),
    title: kanbanTask.title,
    description: kanbanTask.description ?? "",
    workflow_step_id: kanbanTask.workflowStepId,
    position: kanbanTask.position,
    state: kanbanTask.state ?? "CREATED",
    workspace_id: toWorkspaceId(kanbanTask.workspaceId ?? ""),
    workflow_id: toWorkflowId(kanbanTask.workflowId ?? ""),
    priority: kanbanTask.priority ?? "medium",
    repositories:
      kanbanTask.repositories?.map((repository) => ({
        ...repository,
        task_id: toTaskId(kanbanTask.id),
        repository_id: toRepositoryId(repository.repository_id),
        created_at: "",
        updated_at: "",
      })) ?? [],
    workspace_folders: kanbanTask.workspaceFolders?.map((folder) => ({
      ...folder,
      task_id: toTaskId(kanbanTask.id),
    })),
    primary_session_id: kanbanTask.primarySessionId
      ? toSessionId(kanbanTask.primarySessionId)
      : null,
    primary_session_pending_action: kanbanTask.primarySessionPendingAction,
    task_pending_action: kanbanTask.taskPendingAction,
    status_summary: kanbanTask.statusSummary,
    foreground_activity: kanbanTask.foregroundActivity,
    interrupted: kanbanTask.interrupted,
    workspace_orphaned: kanbanTask.workspaceOrphaned,
    auto_start_failed: kanbanTask.autoStartFailed,
    is_from_office: kanbanTask.isFromOffice,
    is_remote_executor: kanbanTask.isRemoteExecutor,
    runner_editable: kanbanTask.runnerEditable,
    runner_ineligible_reason: kanbanTask.runnerIneligibleReason,
    autopilot: kanbanTask.autopilot,
    workflow_agent_overrides: kanbanTask.workflowAgentOverrides,
    parent_id: kanbanTask.parentTaskId ? toTaskId(kanbanTask.parentTaskId) : undefined,
    created_at: kanbanTask.createdAt ?? "",
    updated_at: kanbanTask.updatedAt ?? "",
    metadata: kanbanTask.metadata,
  };
}

export function resolveTaskIds(task: Task | null) {
  const taskValues = task ?? ({} as Task);
  const primaryRepository = taskValues.repositories?.[0];
  return {
    taskId: taskValues.id ?? null,
    workflowId: taskValues.workflow_id ?? null,
    workspaceId: taskValues.workspace_id ?? null,
    projectId: taskValues.project_id ?? null,
    workflowStepId: taskValues.workflow_step_id ?? null,
    primaryExecutorType: taskValues.primary_executor_type ?? null,
    baseBranch: primaryRepository?.base_branch,
    pullRequestTarget: primaryRepository?.branch_policy_pull_request_target || undefined,
    isArchived: !!taskValues.archived_at,
  };
}

function buildPullRequestTargetsByRepository(
  task: Pick<Task, "repositories"> | null,
  repositories: Repository[],
): Record<string, string> {
  const targets: Record<string, string> = {};
  for (const taskRepository of task?.repositories ?? []) {
    const target = taskRepository.branch_policy_pull_request_target?.trim();
    if (!target) continue;
    targets[taskRepository.repository_id] = target;
    const workspaceRepository = repositories.find(
      (candidate) => candidate.id === taskRepository.repository_id,
    );
    if (!workspaceRepository) continue;
    targets[workspaceRepository.id] = target;
    if (workspaceRepository.name) targets[workspaceRepository.name] = target;
    const slug = repositorySlug(workspaceRepository);
    if (slug) targets[slug] = target;
  }
  return targets;
}

/**
 * The detail top bar's actions-menu subject: a live board-row lookup against
 * the workflow snapshots with the flat task list as fallback (the same lookup
 * `useSidebarTaskEdit` performs), NOT the detail page's own task record. The
 * page's own record stays loaded on tasks the board has pruned (e.g. after a
 * peer archives/deletes it, or for a task that was never on any board, such
 * as an Office-managed task), so using it directly would make the
 * "unresolved-row" identifier-only tier (AC-TASKS-TASK-ACTIONS-MENU-002.5)
 * unreachable. Returns null when the subject genuinely has no board row.
 */
export function useTaskActionsMenuBoardRow(task: Task | null): TaskActionsMenuBoardRow | null {
  const taskId = task?.id ?? null;
  const taskPriority = task?.priority;
  const kanbanTasks = useAppStore((state) => state.kanban.tasks);
  const snapshots = useAppStore((state) => state.kanbanMulti.snapshots);
  return useMemo(() => {
    if (!taskId) return null;
    const boardTask = findTaskInSnapshots(taskId, snapshots, kanbanTasks);
    if (!boardTask) return null;
    return {
      id: boardTask.id,
      title: boardTask.title,
      description: boardTask.description,
      workflowStepId: boardTask.workflowStepId,
      state: boardTask.state,
      priority: boardTask.priority ?? taskPriority,
      repositoryId: boardTask.repositoryId,
      repositories: boardTask.repositories,
      parentTaskId: boardTask.parentTaskId,
      primaryExecutorType: boardTask.primaryExecutorType,
      workspaceMode: boardTask.workspaceMode,
    };
  }, [kanbanTasks, snapshots, taskId, taskPriority]);
}

export function resolveTaskPullRequestProps(
  task: Pick<Task, "title" | "repositories"> | null,
  repositories: Repository[] = [],
) {
  const primaryRepository = task?.repositories?.[0];
  return {
    baseBranch: primaryRepository?.base_branch,
    pullRequestTarget: primaryRepository?.branch_policy_pull_request_target || undefined,
    pullRequestTargetsByRepository: buildPullRequestTargetsByRepository(task, repositories),
    taskTitle: task?.title,
  };
}
