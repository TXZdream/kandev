import type { AppState } from "@/lib/state/store";
import { useCallback } from "react";
import { useAppStoreApi } from "@/components/state-provider";
import {
  captureQuickChatLauncherFocus,
  requestQuickChatClose,
  type QuickChatLauncherFocusOptions,
} from "@/components/quick-chat/quick-chat-focus";
import { selectAssistantConversation } from "@/lib/state/slices/ui/quick-chat-activity-selectors";
import { orderQuickChatTabs } from "@/lib/state/slices/ui/quick-chat-tab-order";
import type { QuickChatSessionKind } from "@/lib/state/slices/ui/types";

type QuickChatLauncherOptions = Pick<QuickChatLauncherFocusOptions, "returnFocusRef"> & {
  silentFocusReturn?: boolean;
  toggleWhenOpen?: boolean;
};

function configurationSession(state: AppState, workspaceId: string, tabOrder?: string[]) {
  const chat = state.quickChat;
  const matching = chat.sessions.filter(
    (s) => s.workspaceId === workspaceId && s.kind === "config",
  );
  const active = matching.find((s) => s.sessionId === chat.activeSessionId);
  const selectionReady = chat.selectionReadyByWorkspace[workspaceId];
  const selected = chat.selectionRevisionByWorkspace[workspaceId] > 0 ? active : undefined;
  const remembered = matching.find(
    (s) => s.sessionId === chat.rememberedSelectionByWorkspace[workspaceId]?.config,
  );
  const existing =
    selected ??
    remembered ??
    (selectionReady ? orderQuickChatTabs(matching, tabOrder).sessions[0] : undefined);
  return existing;
}
function workspaceOrder(state: AppState, workspaceId: string) {
  return (
    state.quickChat.tabOrderByWorkspace[workspaceId] ??
    state.userSettings.quickChatTabOrderByWorkspace?.[workspaceId]
  );
}
export function useQuickChatLauncher(
  workspaceId?: string | null,
  kind: QuickChatSessionKind = "chat",
  options: QuickChatLauncherOptions = {},
) {
  const silentFocusReturn = options.silentFocusReturn ?? true;
  const toggleWhenOpen = options.toggleWhenOpen ?? false;
  const returnFocusRef = options.returnFocusRef;
  const store = useAppStoreApi();
  return useCallback(() => {
    if (!workspaceId) return;
    const state = store.getState();
    const { openQuickChat, closeQuickChat, requestQuickChatOpen, quickChat: chat } = state;
    const { isOpen: isQuickChatOpen, sessions: quickChatSessions, activeSessionId } = chat;
    const selectionReady = chat.selectionReadyByWorkspace[workspaceId];
    const tabOrder = workspaceOrder(state, workspaceId);
    const defer = () =>
      tabOrder
        ? requestQuickChatOpen(workspaceId, kind, tabOrder)
        : requestQuickChatOpen(workspaceId, kind);
    if (toggleWhenOpen && isQuickChatOpen) {
      if (!requestQuickChatClose()) closeQuickChat();
      return;
    }
    captureQuickChatLauncherFocus({ silent: silentFocusReturn, returnFocusRef });

    const active = quickChatSessions.some(
      (s) =>
        s.workspaceId === workspaceId &&
        s.sessionId === activeSessionId &&
        (s.kind ?? "chat") === kind,
    );

    if (kind === "chat") {
      if (isQuickChatOpen && active) return;
      if (!selectionReady) return defer();
      openQuickChat(
        selectAssistantConversation(state, workspaceId) ?? "",
        workspaceId,
        undefined,
        kind,
      );
      return;
    }
    const existing = configurationSession(state, workspaceId, tabOrder);
    if (!selectionReady && !existing) return defer();
    openQuickChat(existing?.sessionId ?? "", workspaceId, undefined, kind);
  }, [workspaceId, store, kind, toggleWhenOpen, silentFocusReturn, returnFocusRef]);
}
