"use client";

import { useEffect, useRef } from "react";
import { useAppStore, useAppStoreApi } from "@/components/state-provider";
import { resolveTaskPageBootstrapRecoveryError } from "@/components/task/task-page-content-helpers";
import {
  hasOwnedTaskPageSelection,
  useRenderedTaskSession,
} from "@/components/task/task-page-session-ownership";
import { useAutomaticRecoveryChatOwner } from "@/hooks/domains/session/use-automatic-recovery-chat-owner";
import { useEnsureTaskSession } from "@/hooks/domains/session/use-ensure-task-session";
import { useSessionResumption } from "@/hooks/domains/session/use-session-resumption";
import { useTaskFocus } from "@/hooks/domains/session/use-task-focus";
import { useTaskStatusSummary } from "@/hooks/domains/task/use-task-status-summary";
import { useSearchParams } from "@/lib/routing/client-router";
import { isRequestedSessionUnavailable } from "@/lib/state/task-navigation-selection";
import type { Task } from "@/lib/types/http";

/**
 * Points the global selection at the task the route opened. A selection made
 * inside the task afterwards is never overwritten by a later hydration.
 */
function useSyncActiveSelection(taskId: string, sessionId: string | null) {
  const store = useAppStoreApi();
  const previousTaskId = useRef<string | null>(null);
  useEffect(() => {
    if (sessionId && isRequestedSessionUnavailable(store, sessionId)) return;
    if (hasOwnedTaskPageSelection(store, taskId)) {
      previousTaskId.current = taskId;
      return;
    }
    const state = store.getState();
    if (previousTaskId.current === taskId && state.tasks.activeTaskId !== taskId) return;
    if (sessionId) state.setActiveSessionAuto(taskId, sessionId);
    else state.setActiveTask(taskId);
    previousTaskId.current = taskId;
  }, [store, taskId, sessionId]);
}

/**
 * The session behind an open task: which one to show, creating the first one,
 * resuming it after a restart, and who reports a failed recovery.
 */
export function useTaskThreadSession(
  task: Task,
  routeSessionId: string | null,
  onTaskChanged: () => void,
) {
  const firstSessionId = useAppStore(
    (state) => state.taskSessionsByTask.itemsByTaskId[task.id]?.[0]?.id ?? null,
  );
  // A recovered creation owner may still be preparing this task's first session.
  const creationPending = useSearchParams().get("creation") === "pending";
  const { sessionId, routeSessionUnresolved } = useRenderedTaskSession(
    task.id,
    routeSessionId,
    firstSessionId,
  );
  useSyncActiveSelection(task.id, routeSessionId ?? sessionId);
  const isArchived = task.archived_at != null;
  const ensureSession = useEnsureTaskSession(
    {
      id: task.id,
      isArchived,
      archiveStateKnown: true,
      workflowStepId: task.workflow_step_id,
      workflowId: task.workflow_id,
    },
    { enabled: !creationPending && !routeSessionUnresolved && !sessionId },
  );
  const resumption = useSessionResumption(task.id, sessionId, isArchived, {
    onTaskArchiveConflict: onTaskChanged,
  });
  useTaskFocus(sessionId);

  const isPassthrough = useAppStore((state) =>
    sessionId ? state.taskSessions.items[sessionId]?.is_passthrough === true : false,
  );
  const metadata = useAppStore((state) =>
    sessionId ? (state.taskSessions.items[sessionId]?.metadata ?? null) : null,
  );
  const statusSummary = useTaskStatusSummary(task.id, task.status_summary);
  const recoveryOwnedByChat = useAutomaticRecoveryChatOwner({
    taskId: task.id,
    sessionId,
    recovery: resumption,
    summary: statusSummary,
    disabled: isArchived || isPassthrough,
  });
  const bootstrapFailed =
    resolveTaskPageBootstrapRecoveryError(statusSummary, sessionId, metadata) !== null;
  return {
    sessionId,
    isPassthrough,
    ensureSession,
    resumption,
    recoveryOwnedByChat,
    /** The conversation already reports a failed start of an ACP session. */
    recoveryReportedInChat: bootstrapFailed && !isPassthrough,
  };
}

export type TaskThreadSession = ReturnType<typeof useTaskThreadSession>;
