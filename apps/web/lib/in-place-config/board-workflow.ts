import type { AppState } from "@/lib/state/app-state-types";

export type BoardWorkflow = {
  workflowId: string;
  name: string;
  steps: Array<{ id: string; title: string; position: number; prompt?: string }>;
};

function byPosition<T extends { position: number }>(steps: T[]): T[] {
  return [...steps].sort((a, b) => a.position - b.position);
}

/**
 * The workflow a board column belongs to, with its stages in order: the
 * single-workflow board first, then each workflow of a multi-workflow board.
 */
export function boardWorkflowForStep(
  state: Pick<AppState, "kanban" | "kanbanMulti" | "workflows">,
  stepId: string,
): BoardWorkflow | null {
  const { kanban } = state;
  if (kanban.workflowId && kanban.steps.some((step) => step.id === stepId)) {
    const workflow = state.workflows.items.find((item) => item.id === kanban.workflowId);
    return {
      workflowId: kanban.workflowId,
      name: workflow?.name ?? "",
      steps: byPosition(kanban.steps),
    };
  }
  for (const snapshot of Object.values(state.kanbanMulti.snapshots)) {
    if (snapshot.steps.some((step) => step.id === stepId)) {
      return {
        workflowId: snapshot.workflowId,
        name: snapshot.workflowName,
        steps: byPosition(snapshot.steps),
      };
    }
  }
  return null;
}
