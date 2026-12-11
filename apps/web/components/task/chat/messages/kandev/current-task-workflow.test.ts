import { describe, expect, it } from "vitest";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { currentTaskWorkflow } from "./current-task-workflow";

const created = { id: "wf-a", name: "Default" };

const move = (id: string, status: "applied" | "undone", workflowId: string, taskId = "t1") =>
  ({
    id,
    kind: "task.workflow",
    resource_id: taskId,
    status,
    after: { workflow_id: workflowId, workflow_name: `Name ${workflowId}` },
  }) as WorkspaceChange;

describe("currentTaskWorkflow", () => {
  it("uses the newest applied move for the task", () => {
    const changes = [move("c1", "applied", "wf-b"), move("c2", "applied", "wf-c")];
    expect(currentTaskWorkflow(changes, "t1", created)).toEqual({ id: "wf-c", name: "Name wf-c" });
  });

  it("falls back past undone moves and ignores other tasks", () => {
    const changes = [
      move("c1", "applied", "wf-b"),
      move("c2", "undone", "wf-c"),
      move("c3", "applied", "wf-d", "other"),
    ];
    expect(currentTaskWorkflow(changes, "t1", created)?.id).toBe("wf-b");
    expect(currentTaskWorkflow([move("c1", "undone", "wf-b")], "t1", created)).toBe(created);
  });
});
