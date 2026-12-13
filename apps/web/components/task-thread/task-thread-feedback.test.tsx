import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StateProvider } from "@/components/state-provider";
import { TaskThreadFeedback } from "./task-thread-feedback";
import type { TaskThreadSession } from "./use-task-thread-session";

afterEach(cleanup);

function session(overrides: Partial<TaskThreadSession> = {}): TaskThreadSession {
  return {
    sessionId: "s1",
    isPassthrough: false,
    ensureSession: { status: "idle", error: null, retry: vi.fn() },
    resumption: {
      error: "Session recovery failed",
      notice: null,
      recoveryFailure: null,
      resumptionState: "error",
      resumeSession: vi.fn(),
      retrySessionStatus: vi.fn(),
    },
    recoveryOwnedByChat: false,
    recoveryReportedInChat: false,
    ...overrides,
  } as unknown as TaskThreadSession;
}

function renderFeedback(value: TaskThreadSession, moveError: unknown = null) {
  render(
    <StateProvider>
      <TaskThreadFeedback workspaceId="w1" session={value} moveError={moveError} />
    </StateProvider>,
  );
}

describe("TaskThreadFeedback", () => {
  it("reports a failed stage change and a failed session start", () => {
    renderFeedback(
      session({
        ensureSession: { status: "error", error: new Error("no agent"), retry: vi.fn() },
      }),
      new Error("step is full"),
    );
    expect(screen.getByTestId("task-move-error-banner")).toBeTruthy();
    expect(screen.getByTestId("ensure-session-error-banner")).toBeTruthy();
  });

  it("leaves a failed start to the conversation when it already reports it", () => {
    renderFeedback(session({ recoveryReportedInChat: true }));
    expect(screen.queryByTestId("session-recovery-error")).toBeNull();
  });

  it("reports a failed resume that the conversation does not own", () => {
    renderFeedback(session());
    expect(screen.getByTestId("session-recovery-error")).toBeTruthy();
  });
});
