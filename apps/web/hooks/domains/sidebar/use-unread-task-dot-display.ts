"use client";

import { useAppStore } from "@/components/state-provider";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { getActiveTabForSession } from "@/lib/local-storage";

/** Unread-dot preferences plus the displayed session the open task excludes. */
export function useUnreadTaskDotDisplay() {
  const unreadMessagesEnabled = useAppStore((state) => state.userSettings.unreadTaskDot);
  const delaySeconds = useAppStore((state) => state.userSettings.unreadTaskDotHideDelaySeconds);
  const displayedSessionId = useAppStore((state) => state.tasks.activeSessionId);
  const { isMobile, isTablet } = useResponsiveBreakpoint();
  const chatVisible = useAppStore(
    (state) =>
      !displayedSessionId ||
      (isMobile
        ? (state.mobileSession.activePanelBySessionId[displayedSessionId] ?? "chat") === "chat"
        : !isTablet ||
          (state.tabletSession.activeTabBySessionId[displayedSessionId] ??
            (typeof window !== "undefined"
              ? getActiveTabForSession(displayedSessionId, "chat")
              : "chat")) === "chat"),
  );
  return {
    unreadMessagesEnabled,
    unreadDotHideDelayMs: delaySeconds * 1000,
    displayedSessionId: chatVisible ? displayedSessionId : null,
  };
}
