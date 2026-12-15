import { describe, expect, it } from "vitest";
import type { Task } from "@/lib/types/http";
import { groupTodayTasks } from "./group-today-tasks";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const HOUR_AGO = "2026-12-10T11:00:00Z";

function task(id: string, state: Task["state"], updatedAt: string, extra: Partial<Task> = {}) {
  return { id, state, updated_at: updatedAt, title: id, ...extra } as Task;
}

describe("groupTodayTasks", () => {
  it("puts running tasks and completions into their groups, newest first", () => {
    const groups = groupTodayTasks(
      [
        task("old-done", "COMPLETED", "2026-12-08T12:00:00Z"),
        task("running-a", "IN_PROGRESS", "2026-12-10T09:00:00Z"),
        task("done-a", "COMPLETED", "2026-12-10T08:00:00Z"),
        task("running-b", "SCHEDULING", HOUR_AGO),
        task("done-b", "COMPLETED", "2026-12-09T13:00:00Z"),
      ],
      NOW,
    );
    expect(groups.running.map((t) => t.id)).toEqual(["running-b", "running-a"]);
    expect(groups.doneToday.map((t) => t.id)).toEqual(["done-a", "done-b"]);
    expect(groups.doneEarlier.map((t) => t.id)).toEqual(["old-done"]);
  });

  it("leaves tasks that need the user and quick chats out of both groups", () => {
    const groups = groupTodayTasks(
      [
        task("failed", "FAILED", HOUR_AGO),
        task("permission", "IN_PROGRESS", HOUR_AGO, { task_pending_action: "permission" }),
        task("waiting", "WAITING_FOR_INPUT", HOUR_AGO),
        task("blocked", "BLOCKED", HOUR_AGO),
        task("chat", "IN_PROGRESS", HOUR_AGO, { is_ephemeral: true }),
      ],
      NOW,
    );
    expect(groups).toEqual({ running: [], doneToday: [], doneEarlier: [] });
  });
});
