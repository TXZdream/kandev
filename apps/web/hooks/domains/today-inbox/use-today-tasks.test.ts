import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useTodayTasks } from "./use-today-tasks";

const list = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/domains/kanban-api", () => ({ listTasksByWorkspace: list }));
vi.mock("@/components/state-provider", () => ({ useAppStore: () => 0 }));

it("includes older running tasks across page boundaries without repeating rows or leaking the previous workspace", async () => {
  const tasks = Array.from({ length: 100 }, (_, i) => ({ id: String(i) }));
  list
    .mockResolvedValueOnce({ tasks, total: 102 })
    .mockResolvedValueOnce({ tasks: [tasks[99], { id: "running" }], total: 102 })
    .mockRejectedValueOnce(new Error("denied"));
  const { result, rerender } = renderHook((id: string) => useTodayTasks(id), {
    initialProps: "first",
  });
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  expect(result.current.state.tasks).toHaveLength(101);
  expect(result.current.state.tasks.at(-1)?.id).toBe("running");
  expect(list.mock.calls[1][1].page).toBe(2);
  rerender("second");
  expect(result.current.state.tasks).toEqual([]);
  await waitFor(() => expect(result.current.state.status).toBe("error"));
  expect(result.current.state.tasks).toEqual([]);
});
