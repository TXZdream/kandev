import type { TaskPendingAction, TaskSessionState, TaskState } from "@/lib/types/http";

export type TaskOutcomeState =
  | "working"
  | "needs_you"
  | "ready_for_review"
  | "done"
  | "failed"
  | "idle";

export type TaskOutcomeInputs = {
  taskState: TaskState | undefined;
  sessionState: TaskSessionState | null | undefined;
  pendingAction: TaskPendingAction | null | undefined;
  openHolds: number;
  prs: readonly { state: string; checks_state: string }[];
  mrs: readonly { state: string; pipeline_state: string }[];
};

const RUNNING_SESSION = new Set<TaskSessionState>(["STARTING", "RUNNING"]);

/**
 * The one-word outcome a task header shows. A finished task is done; anything
 * waiting on the user outranks failure and progress, so the header always
 * says what the user has to act on first.
 */
export function taskOutcomeState(input: TaskOutcomeInputs): TaskOutcomeState {
  if (input.taskState === "COMPLETED") return "done";
  if (input.taskState === "BLOCKED" || input.pendingAction || input.openHolds > 0)
    return "needs_you";
  const checks = [
    ...input.prs.filter((pr) => pr.state === "open").map((pr) => pr.checks_state),
    ...input.mrs.filter((mr) => mr.state === "open").map((mr) => mr.pipeline_state),
  ];
  if (
    input.taskState === "FAILED" ||
    input.sessionState === "FAILED" ||
    checks.includes("failure")
  ) {
    return "failed";
  }
  if (input.sessionState && RUNNING_SESSION.has(input.sessionState)) return "working";
  if (checks.length > 0 && checks.every((check) => check === "success")) return "ready_for_review";
  return "idle";
}
