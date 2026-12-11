import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { StateProvider, useAppStoreApi } from "@/components/state-provider";
import { createAppStore } from "@/lib/state/store";
import { useUnreadTaskDotDisplay } from "./use-unread-task-dot-display";

const viewport = vi.hoisted(() => ({
  isMobile: false,
  isTablet: false,
  get usesDesktopWorkbench() {
    return !this.isMobile && !this.isTablet;
  },
}));
vi.mock("@/hooks/use-responsive-breakpoint", () => ({
  useResponsiveBreakpoint: () => viewport,
}));
const SESSION_ID = "selected-session";

it("excludes the displayed desktop conversation", () => {
  viewport.isMobile = false;
  const base = createAppStore().getState();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StateProvider
      initialState={{ tasks: { ...base.tasks, activeTaskId: "t1", activeSessionId: SESSION_ID } }}
    >
      {children}
    </StateProvider>
  );
  const { result, unmount } = renderHook(() => useUnreadTaskDotDisplay(), { wrapper });
  expect(result.current.displayedSessionId).toBe(SESSION_ID);
  unmount();
});

it.each(["chat", "plan", "changes", "files", "terminal"] as const)(
  "excludes a phone conversation only on its Chat surface, not %s",
  (panel) => {
    viewport.isMobile = true;
    const base = createAppStore().getState();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <StateProvider
        initialState={{
          tasks: { ...base.tasks, activeTaskId: "t1", activeSessionId: SESSION_ID },
          mobileSession: { ...base.mobileSession, activePanelBySessionId: { [SESSION_ID]: panel } },
        }}
      >
        {children}
      </StateProvider>
    );
    const { result, unmount } = renderHook(
      () => ({
        display: useUnreadTaskDotDisplay(),
        store: useAppStoreApi(),
      }),
      { wrapper },
    );
    try {
      expect(result.current.display.displayedSessionId).toBe(panel === "chat" ? SESSION_ID : null);
      act(() => result.current.store.getState().setMobileSessionPanel(SESSION_ID, "chat"));
      expect(result.current.display.displayedSessionId).toBe(SESSION_ID);
    } finally {
      unmount();
      viewport.isMobile = false;
    }
  },
);
