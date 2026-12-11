import { describe, expect, it } from "vitest";
import { taskOutcomeState, type TaskOutcomeInputs } from "./outcome-state";

const base: TaskOutcomeInputs = {
  taskState: "IN_PROGRESS",
  sessionState: "WAITING_FOR_INPUT",
  pendingAction: null,
  openHolds: 0,
  pr: null,
};

describe("taskOutcomeState", () => {
  it.each([
    [{ taskState: "COMPLETED", pendingAction: "clarification" }, "done"],
    [{ pendingAction: "permission", sessionState: "FAILED" }, "needs_you"],
    [{ openHolds: 1, sessionState: "RUNNING" }, "needs_you"],
    [{ sessionState: "FAILED" }, "failed"],
    [{ pr: { state: "open", checks_state: "failure" }, sessionState: "RUNNING" }, "failed"],
    [{ sessionState: "STARTING" }, "working"],
    [{ pr: { state: "open", checks_state: "success" } }, "ready_for_review"],
    [{ pr: { state: "merged", checks_state: "failure" } }, "idle"],
    [{}, "idle"],
  ] as const)("maps %o to %s", (overrides, expected) => {
    expect(taskOutcomeState({ ...base, ...(overrides as Partial<TaskOutcomeInputs>) })).toBe(
      expected,
    );
  });
});
