import type { Automation } from "@/lib/types/automation";

export function columnChoices(
  items: Automation[],
  workspace: string,
  step: { id: string; workflow_id: string },
) {
  return items
    .filter((a) => a.workspace_id === workspace)
    .map((automation) => {
      const reasons = [...(automation.column_blockers ?? ["unknown"])];
      if (!automation.workflow_id || !automation.workflow_step_id) reasons.push("missing");
      else if (automation.workflow_id !== step.workflow_id) reasons.push("workflow");
      else if (automation.workflow_step_id !== step.id) reasons.push("step");
      return { automation, reasons };
    })
    .sort(
      (a, b) =>
        Number(!!a.reasons.length) - Number(!!b.reasons.length) ||
        a.automation.name.localeCompare(b.automation.name) ||
        a.automation.id.localeCompare(b.automation.id),
    );
}
