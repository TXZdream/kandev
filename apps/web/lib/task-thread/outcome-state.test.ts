import { describe, expect, it } from "vitest";
import { taskOutcomeState, type TaskOutcomeInputs } from "./outcome-state";

const base: TaskOutcomeInputs = {
  taskState: "IN_PROGRESS",
  sessionState: "WAITING_FOR_INPUT",
  pendingAction: null,
  openHolds: 0,
  prs: [],
  mrs: [],
};

describe("taskOutcomeState", () => {
  it.each([
    [{ taskState: "COMPLETED", pendingAction: "clarification" }, "done"],
    [{ pendingAction: "permission", sessionState: "FAILED" }, "needs_you"],
    [{ openHolds: 1, sessionState: "RUNNING" }, "needs_you"],
    [{ sessionState: "FAILED" }, "failed"],
    [{ prs: [{ state: "open", checks_state: "failure" }], sessionState: "RUNNING" }, "failed"],
    [{ sessionState: "STARTING" }, "working"],
    [{ prs: [{ state: "open", checks_state: "success" }] }, "ready_for_review"],
    [{ prs: [{ state: "merged", checks_state: "failure" }] }, "idle"],
    [{ taskState: "BLOCKED" }, "needs_you"],
    [{ mrs: [{ state: "open", pipeline_state: "success" }] }, "ready_for_review"],
    [{ mrs: [{ state: "merged", pipeline_state: "failure" }] }, "idle"],
    [
      {
        prs: [{ state: "open", checks_state: "success" }],
        mrs: [{ state: "open", pipeline_state: "failure" }],
      },
      "failed",
    ],
    [
      {
        prs: [
          { state: "open", checks_state: "success" },
          { state: "open", checks_state: "pending" },
        ],
      },
      "idle",
    ],
    [{}, "idle"],
  ] as const)("maps %o to %s", (overrides, expected) => {
    expect(taskOutcomeState({ ...base, ...(overrides as Partial<TaskOutcomeInputs>) })).toBe(
      expected,
    );
  });
});
