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
  pr: { state: "open" | "closed" | "merged"; checks_state: string } | null | undefined;
};

const RUNNING_SESSION = new Set<TaskSessionState>(["STARTING", "RUNNING"]);

/**
 * The one-word outcome a task header shows. A finished task is done; anything
 * waiting on the user outranks failure and progress, so the header always
 * says what the user has to act on first.
 */
export function taskOutcomeState(input: TaskOutcomeInputs): TaskOutcomeState {
  if (input.taskState === "COMPLETED") return "done";
  if (input.pendingAction || input.openHolds > 0) return "needs_you";
  const prOpen = input.pr?.state === "open";
  if (
    input.taskState === "FAILED" ||
    input.sessionState === "FAILED" ||
    (prOpen && input.pr?.checks_state === "failure")
  ) {
    return "failed";
  }
  if (input.sessionState && RUNNING_SESSION.has(input.sessionState)) return "working";
  if (prOpen && input.pr?.checks_state === "success") return "ready_for_review";
  return "idle";
}
