import type { AppState } from "@/lib/state/app-state-types";

/**
 * The workflow a board column belongs to: the single-workflow board first,
 * then each workflow of a multi-workflow board.
 */
export function boardWorkflowIdForStep(
  state: Pick<AppState, "kanban" | "kanbanMulti">,
  stepId: string,
): string | null {
  const { kanban } = state;
  if (kanban.workflowId && kanban.steps.some((step) => step.id === stepId)) {
    return kanban.workflowId;
  }
  const snapshot = Object.values(state.kanbanMulti.snapshots).find((item) =>
    item.steps.some((step) => step.id === stepId),
  );
  return snapshot?.workflowId ?? null;
}
