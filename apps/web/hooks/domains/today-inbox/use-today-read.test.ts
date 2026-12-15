import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useTodayRead } from "./use-today-read";

const tick = vi.hoisted(() => ({ value: 0 }));
vi.mock("@/components/state-provider", () => ({ useAppStore: () => tick.value }));

it("coalesces changes during a read and ignores late results from the old workspace", async () => {
  const first = Promise.withResolvers<string[]>();
  const trailing = Promise.withResolvers<string[]>();
  const read = vi
    .fn<(id: string, signal: AbortSignal) => Promise<string[]>>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(trailing.promise)
    .mockResolvedValueOnce(["new-task"]);
  const { rerender, result } = renderHook((id: string) => useTodayRead(id, read), {
    initialProps: "one",
  });
  for (let i = 1; i <= 3; i++) {
    tick.value = i;
    rerender("one");
  }
  expect(read).toHaveBeenCalledTimes(1);
  await act(async () => first.resolve(["old-task"]));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  rerender("two");
  expect(read.mock.calls[1][1].aborted).toBe(true);
  await waitFor(() => expect(result.current.rows).toEqual(["new-task"]));
  await act(async () => trailing.resolve(["stale-task"]));
  expect(result.current.rows).toEqual(["new-task"]);
  expect(read).toHaveBeenCalledTimes(3);
});
