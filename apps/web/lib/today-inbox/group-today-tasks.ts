import type { Task, TaskState } from "@/lib/types/http";

const DAY_MS = 24 * 60 * 60 * 1000;

const RUNNING_STATES: ReadonlySet<TaskState> = new Set(["SCHEDULING", "IN_PROGRESS"]);

export type TodayTaskGroups = {
  running: Task[];
  doneToday: Task[];
  doneEarlier: Task[];
};

/**
 * Splits workspace tasks into the Today groups. Tasks that need the user
 * (failed, blocked, waiting for input) belong to `Needs you`, which has its
 * own sources, so they appear in neither group here.
 */
export function groupTodayTasks(tasks: readonly Task[], now: number): TodayTaskGroups {
  const groups: TodayTaskGroups = { running: [], doneToday: [], doneEarlier: [] };
  for (const task of tasks) {
    if (task.is_ephemeral) continue;
    if (
      RUNNING_STATES.has(task.state) &&
      !task.task_pending_action &&
      !task.primary_session_pending_action
    ) {
      groups.running.push(task);
    } else if (task.state === "COMPLETED") {
      const completedAt = Date.parse(task.updated_at);
      const recent = Number.isFinite(completedAt) && now - completedAt < DAY_MS;
      (recent ? groups.doneToday : groups.doneEarlier).push(task);
    }
  }
  const newestFirst = (a: Task, b: Task) => Date.parse(b.updated_at) - Date.parse(a.updated_at);
  groups.running.sort(newestFirst);
  groups.doneToday.sort(newestFirst);
  groups.doneEarlier.sort(newestFirst);
  return groups;
}
