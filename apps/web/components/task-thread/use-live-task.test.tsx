import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it } from "vitest";
import { StateProvider, useAppStoreApi } from "@/components/state-provider";
import type { AppState } from "@/lib/state/store";
import type { Task } from "@/lib/types/http";
import { useLiveTask } from "./use-live-task";

const task = {
  id: "t1",
  title: "Old title",
  workflow_id: "wf",
  workflow_step_id: "plan",
  state: "TODO",
  position: 0,
  updated_at: "2026-12-01T00:00:00Z",
} as unknown as Task;

it("follows the title, stage, and primary session the board reports after the read", () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StateProvider
      initialState={{ kanban: { workflowId: "wf", steps: [], tasks: [] } } as Partial<AppState>}
    >
      {children}
    </StateProvider>
  );
  const { result } = renderHook(() => ({ store: useAppStoreApi(), live: useLiveTask(task) }), {
    wrapper,
  });
  expect(result.current.live).toBe(task);
  act(() =>
    result.current.store.setState((state) => ({
      kanban: {
        ...state.kanban,
        tasks: [
          {
            id: "t1",
            title: "New title",
            workflowId: "wf",
            workflowStepId: "build",
            position: 0,
            state: "IN_PROGRESS",
            primarySessionId: "s1",
            updatedAt: "2026-12-02T00:00:00Z",
          },
        ],
      } as AppState["kanban"],
    })),
  );
  expect(result.current.live).toMatchObject({
    title: "New title",
    workflow_step_id: "build",
    state: "IN_PROGRESS",
    primary_session_id: "s1",
  });
});
