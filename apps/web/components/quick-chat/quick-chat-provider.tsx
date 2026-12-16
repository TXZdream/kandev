"use client";

import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { useAppStore } from "@/components/state-provider";
import { useSettingsData } from "@/hooks/domains/settings/use-settings-data";
import { useQuickChatResync } from "@/hooks/use-quick-chat-resync";
import { getWebSocketClient } from "@/lib/ws/connection";
import { restoreQuickChatLauncherFocus } from "./quick-chat-focus";
import { createPortal } from "react-dom";
import { RegisterInlineChat, InlineChatActivity, type InlineDestination } from "./inline-chat";
import { QuickChatModal } from "./quick-chat-modal";

// SSR-safe client mount detection without useEffect setState
const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function useIsMounted() {
  return useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);
}

type WorkspaceSelection = {
  sessions: { sessionId: string; workspaceId: string }[];
  isOpen: boolean;
  activeSessionId: string | null;
  activeWorkspace: string | null;
};

export function getWorkspaceId({
  sessions,
  isOpen,
  activeSessionId,
  activeWorkspace,
}: WorkspaceSelection): string | null {
  if (!isOpen) return null;
  return (
    sessions.find((session) => session.sessionId === activeSessionId)?.workspaceId ??
    activeWorkspace
  );
}

/**
 * Global provider for Quick Chat functionality.
 * Today owns the inline destination. Other pages use the shell panel.
 * Preloads agent profiles so they're available when quick chat is opened.
 */
export function QuickChatProvider({ children }: { children: React.ReactNode }) {
  const quickChatSessions = useAppStore((s) => s.quickChat.sessions);
  const isOpen = useAppStore((s) => s.quickChat.isOpen);
  const activeSessionId = useAppStore((s) => s.quickChat.activeSessionId);
  const activeWorkspace = useAppStore((s) => s.workspaces.activeId);
  const mounted = useIsMounted();
  const [destination, register] = useState<InlineDestination | null>(null);
  const wasOpen = useRef(false);

  // Preload agent profiles so they're available when quick chat is opened
  useSettingsData(true);
  // Quick chats are shared across devices: re-read the server's list whenever
  // the socket connects so tabs opened or closed elsewhere show up here too.
  useQuickChatResync(activeWorkspace);
  const connectionStatus = useAppStore((s) => s.connection.status);

  // Keep persisted Quick Chat sessions subscribed while their modal is closed.
  // The sidebar activity indicator must receive the completion event that arms
  // the unseen marker after the conversation view unmounts.
  useEffect(() => {
    if (connectionStatus !== "connected") return;
    const client = getWebSocketClient();
    if (!client) return;
    const unsubscribes = quickChatSessions.map((session) =>
      client.subscribeSession(session.sessionId),
    );
    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [connectionStatus, quickChatSessions]);

  const workspaceId = getWorkspaceId({
    sessions: quickChatSessions,
    isOpen,
    activeSessionId,
    activeWorkspace,
  });

  useEffect(() => {
    if (wasOpen.current && !isOpen) restoreQuickChatLauncherFocus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  const chat = mounted && workspaceId ? <QuickChatModal workspaceId={workspaceId} /> : null;
  return (
    <RegisterInlineChat.Provider value={register}>
      {children}
      {destination
        ? destination.workspaceId === workspaceId &&
          createPortal(
            <InlineChatActivity.Provider value={destination.activity}>
              {chat}
            </InlineChatActivity.Provider>,
            destination.element,
          )
        : chat}
    </RegisterInlineChat.Provider>
  );
}
