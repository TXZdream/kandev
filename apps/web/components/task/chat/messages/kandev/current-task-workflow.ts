import type { WorkspaceChange } from "@/lib/types/workspace-change";

export type TaskWorkflowName = { id: string; name: string };

function snapshotWorkflow(snapshot: unknown): TaskWorkflowName | undefined {
  const record = snapshot as { workflow_id?: unknown; workflow_name?: unknown } | null;
  if (typeof record?.workflow_id !== "string" || !record.workflow_id) return undefined;
  const name = typeof record.workflow_name === "string" ? record.workflow_name : "";
  return { id: record.workflow_id, name: name || record.workflow_id };
}

/**
 * The task's workflow as this conversation last left it: the newest applied
 * workflow change for the task, else the workflow the task was created in.
 */
export function currentTaskWorkflow(
  changes: readonly WorkspaceChange[],
  taskId: string,
  created: TaskWorkflowName | undefined,
): TaskWorkflowName | undefined {
  for (let i = changes.length - 1; i >= 0; i--) {
    const change = changes[i];
    if (change.kind !== "task.workflow" || change.resource_id !== taskId) continue;
    if (change.status === "applied") return snapshotWorkflow(change.after) ?? created;
  }
  return created;
}
