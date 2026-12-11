import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "@/lib/types/http";

const listTaskSessionMessages = vi.fn();
vi.mock("@/lib/api/domains/session-api", () => ({
  listTaskSessionMessages: (...args: unknown[]) => listTaskSessionMessages(...args),
}));

const { useTaskOutcomes } = await import("./use-task-outcomes");

const task = (id: string, sessionId: string | null, updatedAt = "2026-12-10T10:00:00Z") =>
  ({ id, primary_session_id: sessionId, updated_at: updatedAt }) as Task;

const reply = (content: string) => ({
  messages: [
    { author_type: "agent", type: "message", content, created_at: "2026-12-10T10:00:00Z" },
  ],
});

describe("useTaskOutcomes", () => {
  beforeEach(() => listTaskSessionMessages.mockReset());

  it("reads each finished session once and skips tasks without a session", async () => {
    listTaskSessionMessages.mockImplementation(async (sessionId: string) =>
      sessionId === "s-fail" ? Promise.reject(new Error("down")) : reply(`Done in ${sessionId}.`),
    );
    const tasks = [task("a", "s-a"), task("b", null), task("c", "s-fail")];
    const { result, rerender } = renderHook(({ list }) => useTaskOutcomes(list), {
      initialProps: { list: tasks },
    });
    await waitFor(() => expect(result.current).toEqual({ a: "Done in s-a." }));
    expect(listTaskSessionMessages).toHaveBeenCalledWith("s-a", { limit: 20, sort: "desc" });

    rerender({ list: [...tasks] });
    await waitFor(() => expect(result.current).toEqual({ a: "Done in s-a." }));
    expect(listTaskSessionMessages.mock.calls.filter(([id]) => id === "s-a")).toHaveLength(1);
  });

  it("refetches when the task changes", async () => {
    listTaskSessionMessages.mockResolvedValueOnce(reply("First."));
    listTaskSessionMessages.mockResolvedValueOnce(reply("Second."));
    const { result, rerender } = renderHook(({ list }) => useTaskOutcomes(list), {
      initialProps: { list: [task("x", "s-x")] },
    });
    await waitFor(() => expect(result.current).toEqual({ x: "First." }));
    rerender({ list: [task("x", "s-x", "2026-12-10T12:00:00Z")] });
    await waitFor(() => expect(result.current).toEqual({ x: "Second." }));
  });
});
