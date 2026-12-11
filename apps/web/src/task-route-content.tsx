"use client";

import { KanbanTaskShell } from "@/app/tasks/[id]/kanban-task-shell";
import { RetainedManagedConversationTranscript } from "@/components/plugins/retained-managed-conversation-transcript";
import { TaskThread } from "@/components/task-thread/task-thread";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { isDetachedManagedConversation } from "@/lib/plugins/retained-managed-conversation";
import { extractInitialRepositories, extractInitialScripts } from "@/lib/ssr/session-page-state";
import type { TaskDetailRouteView } from "./task-detail-route";

/**
 * The task view for the loaded route. With the command center on, a task opens
 * as the Task Thread and legacy workbench query parameters are ignored.
 */
export function TaskRouteContent({
  route,
  activeSessionId,
  layout,
  simple,
  mode,
}: {
  route: TaskDetailRouteView;
  activeSessionId: string | null;
  layout?: string | null;
  simple?: string;
  mode?: string;
}) {
  const taskThreadEnabled = useFeature("todayInbox");
  if (route.task && isDetachedManagedConversation(route.task)) {
    return <RetainedManagedConversationTranscript task={route.task} sessionId={activeSessionId} />;
  }
  if (taskThreadEnabled && route.task) {
    return <TaskThread task={route.task} sessionId={activeSessionId} />;
  }
  return (
    <KanbanTaskShell
      task={route.task}
      taskId={route.shellTaskId}
      sessionId={activeSessionId}
      initialRepositories={extractInitialRepositories(route.initialState, route.task)}
      initialScripts={extractInitialScripts(route.initialState, route.task)}
      initialTerminals={route.data?.initialTerminals ?? []}
      defaultLayouts={{}}
      initialLayout={layout}
      urlSimple={simple}
      urlMode={mode}
    />
  );
}
