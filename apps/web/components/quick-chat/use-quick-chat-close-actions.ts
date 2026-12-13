"use client";

import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/toast-provider";
import {
  isTaskDeleteDirtyWorktreeError,
  isTaskDeletePreviewOutdatedError,
} from "@/lib/api/task-delete-errors";
import type { DeleteTaskParams } from "@/lib/api/domains/kanban-api";
import { isQuickChatSetupSessionId } from "@/lib/state/slices/ui/quick-chat-session";
import type { QuickChatSession } from "@/lib/state/slices/ui/types";
import {
  adjacentQuickChatTabReference,
  conversationTabReference,
} from "./use-quick-chat-tab-order";

export type QuickChatCloseStore = {
  sessions: QuickChatSession[];
  activeSessionId: string | null;
  taskSessions: Record<string, { task_id: string }>;
  closeQuickChatSession: (sessionId: string) => void;
  removeQuickChatSession: (sessionId: string) => void;
  setActiveQuickChatSession: (sessionId: string, workspaceId: string) => void;
};

export function resolveQuickChatTaskId(
  store: Pick<QuickChatCloseStore, "sessions" | "taskSessions">,
  sessionId: string,
): string | undefined {
  return (
    store.sessions.find((session) => session.sessionId === sessionId)?.taskId ??
    store.taskSessions[sessionId]?.task_id
  );
}

async function deleteQuickChatTask(taskId: string, options: DeleteTaskParams) {
  const { deleteTask } = await import("@/lib/api/domains/kanban-api");
  await deleteTask(taskId, options);
}

type QuickChatTabCloseNavigation = {
  tabOrder: string[];
  activeTabReference: string | undefined;
  onActivateTabReference: (reference: string) => void;
};

function activateQuickChatTabReference(
  store: Pick<QuickChatCloseStore, "setActiveQuickChatSession">,
  workspaceId: string,
  reference: string,
): void {
  if (!reference.startsWith("conversation:")) return;
  const sessionId = reference.slice("conversation:".length);
  if (sessionId) store.setActiveQuickChatSession(sessionId, workspaceId);
}

function useQuickChatSessionClose(
  store: QuickChatCloseStore,
  resetPendingStarts: () => void,
  removeTabReference: (reference: string) => void,
  navigation: QuickChatTabCloseNavigation,
) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { activeTabReference, onActivateTabReference, tabOrder } = navigation;
  const [sessionToClose, setSessionToClose] = useState<string | null>(null);
  const [replacementReference, setReplacementReference] = useState<string | null>(null);

  const handleCloseTab = useCallback(
    (sessionId: string) => {
      resetPendingStarts();
      if (isQuickChatSetupSessionId(sessionId)) {
        setReplacementReference(null);
        store.closeQuickChatSession(sessionId);
        return;
      }
      const reference = conversationTabReference(sessionId);
      setReplacementReference(
        activeTabReference === reference
          ? (adjacentQuickChatTabReference(tabOrder, reference) ?? null)
          : null,
      );
      setSessionToClose(sessionId);
    },
    [activeTabReference, resetPendingStarts, store, tabOrder],
  );

  const handleConfirmClose = useCallback(
    async (options: DeleteTaskParams = {}) => {
      if (!sessionToClose) return;
      const sessionId = sessionToClose;
      const replacement = replacementReference;
      setSessionToClose(null);
      setReplacementReference(null);
      const taskId = resolveQuickChatTaskId(store, sessionId);
      if (!taskId) {
        store.removeQuickChatSession(sessionId);
        removeTabReference(conversationTabReference(sessionId));
        if (replacement) onActivateTabReference(replacement);
        return;
      }
      try {
        await deleteQuickChatTask(taskId, options);
        store.removeQuickChatSession(sessionId);
        removeTabReference(conversationTabReference(sessionId));
        if (replacement) onActivateTabReference(replacement);
      } catch (error) {
        console.error("Failed to delete quick chat task:", error);
        const dirtyWorktree = isTaskDeleteDirtyWorktreeError(error);
        let description = error instanceof Error ? error.message : t("chat:unknownError");
        if (dirtyWorktree) description = t("task:deleteDirtyWorktreeDescription");
        if (isTaskDeletePreviewOutdatedError(error)) description = t("task:deletePreflightError");
        toast({
          title: t(
            dirtyWorktree ? "task:deleteDirtyWorktreeTitle" : "chat:failedToDeleteQuickChat",
          ),
          description,
          variant: "error",
        });
      }
    },
    [
      onActivateTabReference,
      removeTabReference,
      replacementReference,
      sessionToClose,
      store,
      t,
      toast,
    ],
  );

  const taskIdToClose = sessionToClose ? resolveQuickChatTaskId(store, sessionToClose) : undefined;
  return { sessionToClose, taskIdToClose, setSessionToClose, handleCloseTab, handleConfirmClose };
}

type QuickChatCloseActionsOptions = {
  workspaceId: string;
  store: QuickChatCloseStore;
  resetPendingStarts: () => void;
  removeTabReference: (reference: string) => void;
  tabOrder: string[];
};

export function useQuickChatCloseActions({
  workspaceId,
  store,
  resetPendingStarts,
  removeTabReference,
  tabOrder,
}: QuickChatCloseActionsOptions) {
  const activeTabReference = store.activeSessionId
    ? conversationTabReference(store.activeSessionId)
    : undefined;
  const onActivateTabReference = useCallback(
    (reference: string) => activateQuickChatTabReference(store, workspaceId, reference),
    [store, workspaceId],
  );
  const navigation = { tabOrder, activeTabReference, onActivateTabReference };
  return useQuickChatSessionClose(store, resetPendingStarts, removeTabReference, navigation);
}
