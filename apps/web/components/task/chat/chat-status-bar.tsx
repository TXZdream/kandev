"use client";

/**
 * Slim transient status row above the chat composer: renders only active
 * transient conversation state (queued messages, active todo progress, active
 * goal, background work, or an idle next-stage CTA). Task-level metadata
 * (PR/MR, dependencies, autopilot, graph, share, usage) lives in Task Details
 * or Composer Options.
 */

import type { WorkflowMovePreviewTarget } from "../workflow-move-preview-footer";
import { useMemo, type ReactNode } from "react";
import { useAppStore } from "@/components/state-provider";
import { WorkflowMoveProceedButton } from "@/components/task/workflow-move-proceed-button";
import type { WorkflowMoveEntryOptions } from "@/lib/api/domains/kanban-api";
import { PRStatusChip } from "@/components/github/pr-status-chip";
import { MRStatusChip } from "@/components/gitlab/mr-status-chip";
import { RegisteredChangeRequestStatus } from "@/components/integrations/registered-change-request-status";
import { SelectionActionSlot } from "@/components/shared/selection-action-slot";
import { TodoIndicator } from "./todo-indicator";
import { AgentGoalChip } from "./agent-goal-chip";
import { BackgroundWorkChip } from "./background-work/background-work-chip";
import { shouldShowProceed } from "./types";
import { getAgentGoal } from "@/lib/agent-goal";
import { cn } from "@/lib/utils";

type TodoDisplayItem = {
  text: string;
  done?: boolean;
  status?: "pending" | "in_progress" | "completed" | "failed";
};

export function resolveStatusRowTaskId(
  sessionTaskId: string | null,
  statusTaskId: string | null,
): string | null {
  return sessionTaskId ?? statusTaskId;
}

export function shouldRenderChatStatusBar({
  hasTodos,
  hasQueueChip,
  showProceed,
  hasGoal,
}: {
  hasTask?: boolean;
  hasTodos: boolean;
  hasQueueChip: boolean;
  showRightControls?: boolean;
  showProceed: boolean;
  hasGoal?: boolean;
}): boolean {
  return hasTodos || hasQueueChip || showProceed || !!hasGoal;
}

function readACPMetadata(metadata: Record<string, unknown> | null | undefined): unknown {
  const acp = metadata?.acp;
  if (!acp || typeof acp !== "object" || Array.isArray(acp)) return undefined;
  return (acp as Record<string, unknown>).meta;
}

export type ChatStatusBarProps = {
  todoItems: TodoDisplayItem[];
  taskId: string | null;
  sessionId: string | null;
  detailActive?: boolean;
  sessionState: string | null;
  previewTarget?: WorkflowMovePreviewTarget;
  nextStepName: string | null;
  onProceed: (options?: WorkflowMoveEntryOptions) => boolean | void | Promise<boolean | void>;
  isAgentBusy: boolean;
  hasPendingClarification: boolean;
  isMoving: boolean;
  queueChip?: ReactNode;
  showScrollToLastPrompt?: boolean;
  onScrollToLastPrompt?: () => void;
  lastPromptScrollDirection?: "up" | "down";
  showJumpToLatest?: boolean;
  onJumpToLatest?: () => void;
  showScrollToStart?: boolean;
  onScrollToStart?: () => void;
  onFocusComposer?: () => void;
};

/** Retained export for Task Details / external callers rendering change-request status. */
export function ComposerCIStatus({
  taskId,
  standalone = false,
}: {
  taskId: string | null;
  standalone?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 max-w-full flex-wrap items-center gap-1.5 empty:hidden",
        !standalone &&
          "max-md:[&_[data-slot=change-request-status-chip]]:min-h-11 max-md:[&_[data-slot=change-request-status-chip]]:min-w-11 pointer-coarse:[&_[data-slot=change-request-status-chip]]:min-h-11 pointer-coarse:[&_[data-slot=change-request-status-chip]]:min-w-11",
        standalone && "px-2 py-1",
      )}
    >
      <PRStatusChip taskId={taskId} />
      <MRStatusChip taskId={taskId} />
      <RegisteredChangeRequestStatus taskId={taskId} surface="composer" />
    </div>
  );
}

function useActiveAgentGoal(sessionId: string | null) {
  const metadata = useAppStore((state) =>
    sessionId ? readACPMetadata(state.taskSessions.items[sessionId]?.metadata) : undefined,
  );
  return useMemo(() => {
    const goal = getAgentGoal(metadata);
    return goal?.status === "active" ? goal : null;
  }, [metadata]);
}

export function ChatStatusBar({
  todoItems,
  sessionId,
  detailActive = true,
  previewTarget,
  nextStepName,
  onProceed,
  isAgentBusy,
  hasPendingClarification,
  isMoving,
  queueChip,
  onFocusComposer,
}: ChatStatusBarProps) {
  const showTodos = todoItems.length > 0;
  const showProceed = shouldShowProceed(nextStepName, isAgentBusy, hasPendingClarification);
  const activeGoal = useActiveAgentGoal(sessionId);
  const renderStatusBar = shouldRenderChatStatusBar({
    hasTodos: showTodos,
    hasQueueChip: !!queueChip,
    showProceed,
    hasGoal: !!activeGoal,
  });
  if (!renderStatusBar) {
    return (
      <div className="empty:hidden">
        <BackgroundWorkChip
          sessionId={sessionId}
          detailActive={detailActive}
          onRequestComposerFocus={onFocusComposer}
        />
        <SelectionActionSlot />
      </div>
    );
  }
  return (
    <div
      data-testid="chat-status-bar"
      className="flex min-w-0 flex-wrap items-center gap-1.5 py-1 text-xs text-muted-foreground"
    >
      <div className="mr-auto flex min-w-0 max-w-full flex-wrap items-center gap-1.5 empty:hidden">
        {showTodos && <TodoIndicator todos={todoItems} />}
        {activeGoal && <AgentGoalChip key={sessionId ?? "none"} goal={activeGoal} />}
        <BackgroundWorkChip
          sessionId={sessionId}
          detailActive={detailActive}
          onRequestComposerFocus={onFocusComposer}
        />
        {queueChip}
      </div>
      <SelectionActionSlot />
      {showProceed && nextStepName && (
        <WorkflowMoveProceedButton
          previewTarget={previewTarget}
          nextStepName={nextStepName}
          onProceed={onProceed}
          isMoving={isMoving}
          className="h-6 max-w-full max-md:h-auto max-md:min-h-11 max-md:min-w-11 max-md:whitespace-normal max-md:break-words pointer-coarse:h-auto pointer-coarse:min-h-11 pointer-coarse:whitespace-normal pointer-coarse:break-words"
          testId="proceed-next-step"
        />
      )}
    </div>
  );
}
