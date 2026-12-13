"use client";

import { RetainedManagedConversationTranscript } from "@/components/plugins/retained-managed-conversation-transcript";
import { TaskLoadErrorState } from "@/components/task/task-load-error-state";
import { TaskRemovalBoundary } from "@/components/task/task-removal-boundary";
import { TaskThread } from "@/components/task-thread/task-thread";
import { isDetachedManagedConversation } from "@/lib/plugins/retained-managed-conversation";
import type { TaskDetailRouteView } from "./task-detail-route";
import { useTaskDetailRouteRefresh } from "./task-detail-route-refresh";

/** The task view for the loaded route: the Task Thread, or why it cannot open. */
export function TaskRouteContent({
  route,
  activeSessionId,
}: {
  route: TaskDetailRouteView;
  activeSessionId: string | null;
}) {
  const later = useTaskDetailRouteRefresh(route.shellTaskId);
  const { readState } = route;
  const retrying = readState.phase === "loading" || readState.phase === "retrying";
  if (route.task && isDetachedManagedConversation(route.task)) {
    return <RetainedManagedConversationTranscript task={route.task} sessionId={activeSessionId} />;
  }
  if (route.task) {
    return (
      <TaskRemovalBoundary taskId={route.task.id}>
        <TaskThread
          task={later.task?.id === route.task.id ? later.task : route.task}
          sessionId={activeSessionId}
          readRecovery={{
            exhausted: readState.exhausted,
            temporary: readState.temporary,
            retrying,
            onRetry: later.retry,
          }}
          onTaskChanged={later.refresh}
        />
      </TaskRemovalBoundary>
    );
  }
  return (
    <TaskLoadErrorState
      temporaryError={readState.temporary}
      retrying={retrying}
      onRetry={readState.temporary ? later.retry : undefined}
    />
  );
}
