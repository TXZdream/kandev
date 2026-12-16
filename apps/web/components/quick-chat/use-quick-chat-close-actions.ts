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
import { nextConversationAfterDelete } from "./quick-chat-history-order";
import { conversationTabReference } from "./use-quick-chat-tab-order";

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
  persistedSessions: QuickChatSession[];
  activeSessionId: string | null;
  onActivateSession: (sessionId: string) => void;
};

function useQuickChatSessionClose(
  store: QuickChatCloseStore,
  resetPendingStarts: () => void,
  removeTabReference: (reference: string) => void,
  navigation: QuickChatTabCloseNavigation,
) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { activeSessionId, onActivateSession, persistedSessions } = navigation;
  const [sessionToClose, setSessionToClose] = useState<string | null>(null);
  const [replacementSessionId, setReplacementSessionId] = useState<string | null>(null);

  const handleCloseTab = useCallback(
    (sessionId: string) => {
      resetPendingStarts();
      if (isQuickChatSetupSessionId(sessionId)) {
        setReplacementSessionId(null);
        store.closeQuickChatSession(sessionId);
        return;
      }
      setReplacementSessionId(
        activeSessionId === sessionId
          ? nextConversationAfterDelete(persistedSessions, sessionId)
          : null,
      );
      setSessionToClose(sessionId);
    },
    [activeSessionId, persistedSessions, resetPendingStarts, store],
  );

  const handleConfirmClose = useCallback(
    async (options: DeleteTaskParams = {}) => {
      if (!sessionToClose) return;
      const sessionId = sessionToClose;
      const replacement = replacementSessionId;
      setSessionToClose(null);
      setReplacementSessionId(null);
      const taskId = resolveQuickChatTaskId(store, sessionId);
      if (!taskId) {
        store.removeQuickChatSession(sessionId);
        removeTabReference(conversationTabReference(sessionId));
        if (replacement) onActivateSession(replacement);
        return;
      }
      try {
        await deleteQuickChatTask(taskId, options);
        store.removeQuickChatSession(sessionId);
        removeTabReference(conversationTabReference(sessionId));
        if (replacement) onActivateSession(replacement);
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
    [onActivateSession, removeTabReference, replacementSessionId, sessionToClose, store, t, toast],
  );

  const taskIdToClose = sessionToClose ? resolveQuickChatTaskId(store, sessionToClose) : undefined;
  return { sessionToClose, taskIdToClose, setSessionToClose, handleCloseTab, handleConfirmClose };
}

type QuickChatCloseActionsOptions = {
  workspaceId: string;
  store: QuickChatCloseStore;
  resetPendingStarts: () => void;
  removeTabReference: (reference: string) => void;
  persistedSessions: QuickChatSession[];
};

export function useQuickChatCloseActions({
  workspaceId,
  store,
  resetPendingStarts,
  removeTabReference,
  persistedSessions,
}: QuickChatCloseActionsOptions) {
  const onActivateSession = useCallback(
    (sessionId: string) => store.setActiveQuickChatSession(sessionId, workspaceId),
    [store, workspaceId],
  );
  const navigation = {
    persistedSessions,
    activeSessionId: store.activeSessionId,
    onActivateSession,
  };
  return useQuickChatSessionClose(store, resetPendingStarts, removeTabReference, navigation);
}
