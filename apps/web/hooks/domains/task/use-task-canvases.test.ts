import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invalidateCanvasLifecycle } from "@/lib/canvas-lifecycle";

const mocks = vi.hoisted(() => ({ list: vi.fn(), enabled: true }));

vi.mock("@/lib/api/domains/canvas-api", () => ({ listTaskCanvases: mocks.list }));
vi.mock("@/hooks/domains/features/use-feature", () => ({ useFeature: () => mocks.enabled }));
vi.mock("@/components/state-provider", () => ({
  useAppStore: (selector: (state: unknown) => unknown) =>
    selector({ connection: { status: "connected" } }),
}));

import { useTaskCanvases } from "./use-task-canvases";

const ids = (canvases: Array<{ id: string }>) => canvases.map((canvas) => canvas.id);

beforeEach(() => {
  mocks.enabled = true;
  mocks.list.mockReset();
});
afterEach(cleanup);

describe("useTaskCanvases", () => {
  it("lists openable canvases and picks up one published later", async () => {
    mocks.list.mockResolvedValue({
      canvases: [
        { id: "first", status: "active" },
        { id: "old", status: "archived" },
      ],
    });
    const { result } = renderHook(() => useTaskCanvases("task-1", "workspace-1"));
    await waitFor(() => expect(ids(result.current)).toEqual(["first"]));

    mocks.list.mockResolvedValue({
      canvases: [
        { id: "first", status: "active" },
        { id: "second", status: "pending" },
      ],
    });
    act(() => invalidateCanvasLifecycle());
    await waitFor(() => expect(ids(result.current)).toEqual(["first", "second"]));
  });

  it("drops the previous task's canvases as soon as another task opens", async () => {
    mocks.list.mockResolvedValueOnce({ canvases: [{ id: "first", status: "active" }] });
    const { result, rerender } = renderHook(({ taskId }) => useTaskCanvases(taskId, "w"), {
      initialProps: { taskId: "task-1" },
    });
    await waitFor(() => expect(ids(result.current)).toEqual(["first"]));

    mocks.list.mockReturnValue(new Promise(() => undefined));
    rerender({ taskId: "task-2" });
    expect(result.current).toEqual([]);
  });

  it("reads nothing while the canvases feature is off", () => {
    mocks.enabled = false;
    const { result } = renderHook(() => useTaskCanvases("task-1", "workspace-1"));
    expect(result.current).toEqual([]);
    expect(mocks.list).not.toHaveBeenCalled();
  });
});
