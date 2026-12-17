import { expect, it } from "vitest";
import { columnState, eligibleForColumn } from "@/hooks/domains/kanban/use-column-automations";
import type { Automation } from "@/lib/types/automation";
it("manual lifecycle", () => {
  expect(columnState("WAITING_FOR_INPUT", 1)).toBe("waiting");
  expect(columnState("succeeded", 1)).toBe("running");
  expect(columnState("FAILED", 0)).toBe("failed");
  expect(columnState("skipped", 0)).toBe("skipped");
});
it("only offers normal tasks targeting this step", () => {
  const a = { task_mode: "normal_task", workflow_step_id: "s" } as Automation;
  expect(eligibleForColumn(a, "s")).toBe(true);
  expect(eligibleForColumn(a, "other")).toBe(false);
  expect(eligibleForColumn({ ...a, task_mode: "automation_run" }, "s")).toBe(false);
});
