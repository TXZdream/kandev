import type { KanbanState } from "@/lib/state/slices";

export function workflowStepTitle(
  task: KanbanState["tasks"][number],
  stepTitleById: Map<string, string>,
): string | undefined {
  if (!task.workflowStepId) return undefined;
  return stepTitleById.get(task.workflowStepId as string);
}

export type SidebarStepInfo = {
  id: string;
  title: string;
  color: string;
  position: number;
  events?: { on_enter?: Array<{ type: string; config?: Record<string, unknown> }> };
};

export type WorkflowSnapshotMap = Record<
  string,
  { steps: SidebarStepInfo[]; tasks: KanbanState["tasks"] }
>;

export type AggregatedSidebarTasks = {
  allTasks: Array<KanbanState["tasks"][number] & { _workflowId: string }>;
  allSteps: SidebarStepInfo[];
  stepsByWorkflowId: Record<string, SidebarStepInfo[]>;
};
