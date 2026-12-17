"use client";

import { useViewedTask } from "@/components/task/task-updates";
import { useAppStore } from "@/components/state-provider";
import { TaskCommands } from "@/components/task-commands";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ForkReviewTaskStart } from "@/components/task/fork-review-task-start";
import { TaskArchivedProvider } from "@/components/task/task-archived-context";
import { TaskLaunchErrorProvider } from "@/components/task/task-launch-error-context";
import type { TaskNavigationReadRecovery } from "@/components/task/task-navigation-read-feedback";
import { useWorkflowStepsById } from "@/hooks/domains/kanban/use-workflow-steps-by-id";
import { TaskChatPanel } from "@/components/task/task-chat-panel";
import { ClarificationDraftProvider } from "@/components/task/chat/clarification-draft-context";
import { TaskPanelLayoutProvider } from "@/components/task/task-panel-context";
import { PassthroughToolbar } from "@/components/task/passthrough-toolbar";
import { ConfirmationCard } from "@/components/assistant-holds/confirmation-card";
import { ChangeReceipts } from "@/components/quick-chat/change-receipts";
import {
  useOpenAssistantHolds,
  useLoadOpenAssistantHolds,
} from "@/hooks/domains/assistant-holds/use-assistant-holds";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { Task } from "@/lib/types/http";
import { TaskThreadDetails } from "./task-thread-details";
import { TaskThreadFeedback } from "./task-thread-feedback";
import { TaskThreadSessionCommands } from "./task-thread-session-commands";
import { TaskThreadHeader, type TaskThreadView } from "./task-thread-header";
import { TaskThreadPanelHost } from "./task-thread-panels";
import { useTaskOutcomeState } from "./task-thread-outcome";
import { useLiveTask } from "./use-live-task";
import { useTaskThreadSession, type TaskThreadSession } from "./use-task-thread-session";

function useTaskHolds(task: Task): AssistantHold[] {
  const active = useAppStore((s) => s.workspaces.activeId);
  useLoadOpenAssistantHolds(active === task.workspace_id ? null : task.workspace_id);
  const holds = useOpenAssistantHolds(task.workspace_id);
  return useMemo(() => holds.filter((hold) => hold.task_id === task.id), [holds, task.id]);
}

/** Irreversible actions waiting on the user, pinned above the conversation. */
function PinnedDecisions({ holds }: { holds: AssistantHold[] }) {
  if (holds.length === 0) return null;
  return (
    <div className="flex shrink-0 flex-col gap-2 pt-3" data-testid="task-thread-decisions">
      {holds.map((hold) => (
        <ConfirmationCard key={hold.id} hold={hold} />
      ))}
    </div>
  );
}

/** The conversation, or what stands in for it before and in CLI mode. */
function TaskThreadBody({ task, session }: { task: Task; session: TaskThreadSession }) {
  const { sessionId } = session;
  const steps = useWorkflowStepsById(task.workflow_id);
  if (!sessionId && session.ensureSession.status === "manual_start_required") {
    return (
      <div className="flex min-h-0 flex-1 overflow-auto" data-testid="session-chat">
        <ForkReviewTaskStart key={task.id} task={task} workflowSteps={steps} />
      </div>
    );
  }
  if (session.isPassthrough) {
    return (
      <PassthroughToolbar
        key={sessionId}
        sessionId={sessionId}
        taskId={task.id}
        isVisible
        detailActive
      />
    );
  }
  return (
    <TaskChatPanel
      pinClarification
      hideSessionsDropdown
      sessionId={sessionId}
      taskId={sessionId ? task.id : null}
      statusTaskId={task.id}
      workspaceId={task.workspace_id}
      isVisible
      detailActive
    />
  );
}

/** Feedback about the last stage change, cleared when another task opens. */
function useMoveError(taskId: string) {
  const [failure, setFailure] = useState<{ taskId: string; error: unknown } | null>(null);
  const clear = useCallback(() => setFailure(null), []);
  const report = useCallback((error: unknown) => setFailure({ taskId, error }), [taskId]);
  return { error: failure?.taskId === taskId ? failure.error : null, clear, report };
}

/**
 * A task as one column: outcome header, what went wrong, pinned decisions,
 * then the conversation with the agent and its composer. A CLI-mode session
 * shows the agent's own terminal in place of the conversation.
 */
export function TaskThread({
  task: loadedTask,
  sessionId: routeSessionId,
  readRecovery,
  onTaskChanged,
}: {
  task: Task;
  sessionId: string | null;
  readRecovery?: TaskNavigationReadRecovery;
  onTaskChanged: () => void;
}) {
  const task = useLiveTask(loadedTask);
  const session = useTaskThreadSession(task, routeSessionId, onTaskChanged);
  const { sessionId, isPassthrough, resumption } = session;
  const holds = useTaskHolds(task);
  const outcome = useTaskOutcomeState(task, holds.length);
  const moveError = useMoveError(task.id);
  const [view, setView] = useState<TaskThreadView>("conversation");
  useEffect(() => {
    setView("conversation");
  }, [task.id]);
  const isArchived = task.archived_at != null;
  const archived = useMemo(() => ({ isArchived }), [isArchived]);
  const showingDetails = view === "details";
  useViewedTask(task.id, showingDetails ? null : sessionId);
  return (
    <TaskArchivedProvider value={archived}>
      <TaskLaunchErrorProvider
        value={{
          taskId: task.id,
          workspaceId: task.workspace_id,
          statusSummary: task.status_summary,
          repositories: task.repositories,
          automaticRecovery: resumption,
          automaticRecoveryOwnerSessionId: session.recoveryOwnedByChat ? sessionId : null,
        }}
      >
        <TaskPanelLayoutProvider taskId={task.id} workspaceId={task.workspace_id}>
          <ClarificationDraftProvider taskId={task.id}>
            <TaskThreadPanelHost
              taskId={task.id}
              sessionId={sessionId}
              isPassthrough={isPassthrough}
            >
              <div
                className="conversation-paper-frame flex h-full min-h-0 w-full flex-col bg-background"
                data-testid="task-thread"
              >
                <TaskCommands task={task} />
                {!isArchived && (
                  <TaskThreadSessionCommands taskId={task.id} sessionId={sessionId} />
                )}
                <TaskThreadHeader
                  task={task}
                  sessionId={sessionId}
                  outcome={outcome}
                  isPassthrough={isPassthrough}
                  view={view}
                  onViewChange={setView}
                />
                <TaskThreadFeedback
                  workspaceId={task.workspace_id}
                  session={session}
                  moveError={moveError.error}
                  readRecovery={readRecovery}
                />
                <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-2 md:px-6">
                  <div className="max-h-[25dvh] shrink-0 overflow-y-auto overscroll-contain empty:hidden">
                    <PinnedDecisions holds={holds} />
                    {sessionId && (
                      <ChangeReceipts workspaceId={task.workspace_id} sessionId={sessionId} />
                    )}
                  </div>
                  {showingDetails && (
                    <TaskThreadDetails
                      task={task}
                      sessionId={sessionId}
                      outcome={outcome}
                      onMoveStart={moveError.clear}
                      onMoveError={moveError.report}
                    />
                  )}
                  <div
                    className={showingDetails ? "hidden" : "flex min-h-0 flex-1 flex-col pb-2"}
                    inert={showingDetails}
                    data-testid="task-thread-body"
                  >
                    <TaskThreadBody task={task} session={session} />
                  </div>
                </div>
              </div>
            </TaskThreadPanelHost>
          </ClarificationDraftProvider>
        </TaskPanelLayoutProvider>
      </TaskLaunchErrorProvider>
    </TaskArchivedProvider>
  );
}
