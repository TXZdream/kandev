import { expect, it } from "vitest";
import type { Automation } from "@/lib/types/automation";
import { columnChoices } from "./column-choices";

it("keeps visible blocked choices, combines reasons and excludes foreign workspaces", () => {
  const a = {
    id: "a",
    name: "Release",
    workspace_id: "w",
    workflow_id: "wf",
    workflow_step_id: "s",
    column_blockers: [],
    resource_revision: 1,
  } as unknown as Automation;
  const choices = columnChoices(
    [
      { ...a, id: "b", workflow_step_id: "other", column_blockers: ["credentials", "retry"] },
      a,
      { ...a, workspace_id: "other" },
      { ...a, id: "c", column_blockers: undefined },
    ],
    "w",
    { id: "s", workflow_id: "wf" },
  );
  expect(choices.map((c) => c.automation.id)).toEqual(["a", "b", "c"]);
  expect(choices.map((c) => c.reasons)).toEqual([
    [],
    ["credentials", "retry", "step"],
    ["unknown"],
  ]);
});
