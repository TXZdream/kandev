import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { useSyncExternalStore, type ComponentProps } from "react";
import { SelectionActionSlotProvider } from "@/components/shared/selection-action-slot";
import { ChatStatusBar, shouldRenderChatStatusBar } from "./chat-status-bar";

const PROCEED_TEST_ID = "proceed-next-step";

const statusStore = vi.hoisted(() => {
  const state = {
    features: { agentBackgroundWork: false },
    connection: { status: "disconnected" as const },
    taskSessions: {
      items: {
        "session-1": {
          id: "session-1",
          task_id: "",
          state: "IDLE",
          metadata: {
            acp: {
              meta: {
                goal: {
                  objective: "Coordinate contributor PR reviews",
                  status: "active",
                  createdAt: 10,
                  updatedAt: 20,
                },
              },
            },
          },
        },
        "session-no-goal": {
          id: "session-no-goal",
          task_id: "task-1",
          state: "IDLE",
          metadata: {},
        },
      },
    },
  };
  const listeners = new Set<() => void>();
  return {
    state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

vi.mock("@/components/state-provider", () => ({
  useAppStore: <T,>(selector: (state: typeof statusStore.state) => T) =>
    selector(
      useSyncExternalStore(
        statusStore.subscribe,
        () => statusStore.state,
        () => statusStore.state,
      ),
    ),
}));
vi.mock("@/components/task/workflow-move-proceed-button", () => ({
  WorkflowMoveProceedButton: ({ testId }: { testId?: string }) => (
    <button type="button" data-testid={testId ?? PROCEED_TEST_ID} />
  ),
}));
vi.mock("./todo-indicator", () => ({
  TodoIndicator: ({ todos }: { todos: unknown[] }) => (
    <span data-testid="todo-indicator">{todos.length}</span>
  ),
}));
vi.mock("./agent-goal-chip", () => ({
  AgentGoalChip: ({ goal }: { goal: { objective: string } | null }) =>
    goal ? <span data-testid="agent-goal-chip">{goal.objective}</span> : null,
}));
vi.mock("./background-work/background-work-chip", () => ({
  BackgroundWorkChip: () => null,
}));

afterEach(() => cleanup());

function renderStatus(overrides: Partial<ComponentProps<typeof ChatStatusBar>> = {}) {
  return render(
    <SelectionActionSlotProvider>
      <ChatStatusBar
        todoItems={[]}
        taskId={null}
        sessionId="session-1"
        sessionState="IDLE"
        nextStepName={null}
        onProceed={vi.fn()}
        isAgentBusy={false}
        hasPendingClarification={false}
        isMoving={false}
        {...overrides}
      />
    </SelectionActionSlotProvider>,
  );
}

// @covers AC-UI-ASSISTANT-TIMELINE-002.2
describe("dissolved ChatStatusBar", () => {
  it("renders only active transient pills (goal, todos, queue, idle proceed)", () => {
    renderStatus({
      todoItems: [{ text: "Verify login", status: "in_progress" }],
      queueChip: <span data-testid="queue-chip" />,
      nextStepName: "Review",
    });

    expect(screen.getByTestId("chat-status-bar")).toBeTruthy();
    expect(screen.getByTestId("todo-indicator")).toBeTruthy();
    expect(screen.getByTestId("agent-goal-chip").textContent).toContain(
      "Coordinate contributor PR reviews",
    );
    expect(screen.getByTestId("queue-chip")).toBeTruthy();
    expect(screen.getByTestId(PROCEED_TEST_ID)).toBeTruthy();
  });

  it("omits task-level metadata duplicates (PR/MR, usage, graph, share) even when taskId is set", () => {
    renderStatus({
      taskId: "task-1",
      sessionId: "session-no-goal",
      nextStepName: null,
    });

    expect(screen.queryByTestId("chat-status-bar")).toBeNull();
    expect(screen.queryByTestId("conversation-usage-trigger")).toBeNull();
    expect(screen.queryByTestId("task-graph-button")).toBeNull();
    expect(screen.queryByTestId("share-task-button")).toBeNull();
    expect(screen.queryByTestId("registered-review-status")).toBeNull();
  });

  it("only returns true from shouldRenderChatStatusBar for transient conversation state", () => {
    expect(
      shouldRenderChatStatusBar({
        hasTask: true,
        hasTodos: false,
        hasQueueChip: false,
        showRightControls: true,
        showProceed: false,
        hasGoal: false,
      }),
    ).toBe(false);

    expect(
      shouldRenderChatStatusBar({
        hasTodos: false,
        hasQueueChip: true,
        showProceed: false,
        hasGoal: false,
      }),
    ).toBe(true);
  });
});
