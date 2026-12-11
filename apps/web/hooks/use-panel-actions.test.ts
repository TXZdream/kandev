import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useTaskThreadPanelStore } from "@/lib/state/task-thread-panel-store";
import { usePanelActions } from "./use-panel-actions";

const appState = vi.hoisted(() => ({
  value: { tasks: { activeTaskId: "task-1" as string | null } },
}));

vi.mock("@/components/state-provider", () => ({
  useAppStoreApi: () => ({ getState: () => appState.value }),
}));

beforeEach(() => {
  appState.value.tasks.activeTaskId = "task-1";
  useTaskThreadPanelStore.setState({ openPanelByTaskId: {} });
});

describe("usePanelActions", () => {
  it("opens the active task's plan beside the Task Thread", () => {
    const { result } = renderHook(() => usePanelActions());
    act(() => result.current.addPlan());
    expect(useTaskThreadPanelStore.getState().openPanelByTaskId).toEqual({ "task-1": "plan" });
  });

  it("does nothing without an active task", () => {
    appState.value.tasks.activeTaskId = null;
    const { result } = renderHook(() => usePanelActions());
    act(() => result.current.addPlan());
    expect(useTaskThreadPanelStore.getState().openPanelByTaskId).toEqual({});
  });
});
