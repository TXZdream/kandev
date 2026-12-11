"use client";

import { TaskCommands } from "@/components/task-commands";
import { useMemo } from "react";
import { useAppStore } from "@/components/state-provider";
import { TaskChatPanel } from "@/components/task/task-chat-panel";
import { PassthroughToolbar } from "@/components/task/passthrough-toolbar";
import { ConfirmationCard } from "@/components/assistant-holds/confirmation-card";
import { useOpenAssistantHolds } from "@/hooks/domains/assistant-holds/use-assistant-holds";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { Task } from "@/lib/types/http";
import { TaskThreadHeader } from "./task-thread-header";
import { useTaskOutcomeState } from "./task-thread-outcome";

function useTaskHolds(task: Task): AssistantHold[] {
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

/**
 * A task as one column: outcome header, pinned decisions, then the
 * conversation with the agent and its composer. A CLI-mode session shows the
 * agent's own terminal in place of the conversation.
 */
export function TaskThread({ task, sessionId }: { task: Task; sessionId: string | null }) {
  const holds = useTaskHolds(task);
  const outcome = useTaskOutcomeState(task, holds.length);
  const isPassthrough = useAppStore((state) =>
    sessionId ? state.taskSessions.items[sessionId]?.is_passthrough === true : false,
  );
  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background" data-testid="task-thread">
      <TaskCommands task={task} />
      <TaskThreadHeader
        task={task}
        sessionId={sessionId}
        outcome={outcome}
        isPassthrough={isPassthrough}
      />
      <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-2 md:px-6">
        <PinnedDecisions holds={holds} />
        <div className="flex min-h-0 flex-1 flex-col pb-2" data-testid="task-thread-body">
          {isPassthrough ? (
            <PassthroughToolbar
              key={sessionId}
              sessionId={sessionId}
              taskId={task.id}
              isVisible
              detailActive
            />
          ) : (
            <TaskChatPanel
              sessionId={sessionId}
              taskId={sessionId ? task.id : null}
              statusTaskId={task.id}
              workspaceId={task.workspace_id}
              isVisible
              detailActive
            />
          )}
        </div>
      </div>
    </div>
  );
}
