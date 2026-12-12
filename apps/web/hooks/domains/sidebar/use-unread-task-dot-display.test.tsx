import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it } from "vitest";
import { StateProvider } from "@/components/state-provider";
import { createAppStore } from "@/lib/state/store";
import { useUnreadTaskDotDisplay } from "./use-unread-task-dot-display";

const SESSION_ID = "selected-session";

it("excludes the displayed conversation", () => {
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
