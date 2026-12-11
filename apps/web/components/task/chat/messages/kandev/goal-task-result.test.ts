import { describe, expect, it } from "vitest";
import { parseGoalTaskResult } from "./goal-task-result";

describe("parseGoalTaskResult", () => {
  it("reads a created task with its resolved choices", () => {
    const parsed = parseGoalTaskResult({
      status: "resolved",
      workspace_id: "ws",
      repository: { id: "repo-api", name: "api", reason: "only" },
      workflow: { id: "wf", name: "Development", reason: "default" },
      agent_profile_id: "profile",
      task: { id: "task-1", title: "Health check" },
    });
    expect(parsed).toEqual({
      status: "resolved",
      workspaceId: "ws",
      repository: { id: "repo-api", name: "api", reason: "only" },
      workflow: { id: "wf", name: "Development", reason: "default" },
      agentProfileId: "profile",
      candidates: [],
      task: { id: "task-1", title: "Health check" },
    });
  });

  it("keeps ambiguous candidates and drops malformed ones", () => {
    const parsed = parseGoalTaskResult({
      status: "ambiguous",
      candidates: [{ id: "a", name: "api" }, { name: "no id" }, "junk", { id: "b" }],
    });
    expect(parsed.status).toBe("ambiguous");
    expect(parsed.candidates).toEqual([
      { id: "a", name: "api", reason: undefined },
      { id: "b", name: "b", reason: undefined },
    ]);
    expect(parsed.task).toBeUndefined();
  });

  it("ignores unknown statuses and non-object results", () => {
    expect(parseGoalTaskResult({ status: "exploded" }).status).toBeUndefined();
    expect(parseGoalTaskResult("text")).toEqual({ candidates: [] });
  });
});
