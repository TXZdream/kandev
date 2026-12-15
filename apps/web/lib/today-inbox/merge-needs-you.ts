import type { Task } from "@/lib/types/http";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { ClarificationInboxBundle } from "@/lib/types/clarification-inbox";
import type { FailedInboxRow } from "@/lib/types/failed-inbox";
import type { PRAttentionTask } from "@/lib/types/pr-attention";

export type NeedsYouItem =
  | { kind: "task"; key: string; at: string; task: Task }
  | { kind: "clarification"; key: string; at?: string; bundle: ClarificationInboxBundle }
  | { kind: "hold"; key: string; at?: string; hold: AssistantHold }
  | { kind: "failed"; key: string; at?: string; row: FailedInboxRow }
  | { kind: "pr"; key: string; at?: string; task: PRAttentionTask };

export type NeedsYouSources = {
  tasks?: Task[];
  bundles: ClarificationInboxBundle[];
  holds: AssistantHold[];
  failedRows: FailedInboxRow[];
  prTasks: PRAttentionTask[];
};

/** A pull request has waited since its earliest observed attention reason. */
function prSince(task: PRAttentionTask): string | undefined {
  let earliest: string | undefined;
  for (const pr of task.prs) {
    for (const reason of pr.reasons) {
      if (reason.observed_at && (!earliest || reason.observed_at < earliest)) {
        earliest = reason.observed_at;
      }
    }
  }
  return earliest;
}

function sinceMs(at: string | undefined): number {
  const ms = at ? Date.parse(at) : Number.NaN;
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
}

/**
 * Every item waiting on the user in one list, oldest first. Items without a
 * known start time go last, in source order.
 */
export function mergeNeedsYou(sources: NeedsYouSources): NeedsYouItem[] {
  const items: NeedsYouItem[] = [
    ...sources.bundles.map((bundle) => ({
      kind: "clarification" as const,
      key: `clarification:${bundle.pending_id}`,
      at: bundle.created_at,
      bundle,
    })),
    ...sources.holds.map((hold) => ({
      kind: "hold" as const,
      key: `hold:${hold.id}`,
      at: hold.created_at,
      hold,
    })),
    ...sources.failedRows.map((row) => ({
      kind: "failed" as const,
      key: `failed:${row.task_id}`,
      at: row.failure_instant,
      row,
    })),
    ...sources.prTasks.map((task) => ({
      kind: "pr" as const,
      key: `pr:${task.task_id}`,
      at: prSince(task),
      task,
    })),
  ];
  const represented = representedTaskIds(sources);
  for (const task of sources.tasks ?? []) {
    if (task.is_ephemeral || represented.has(task.id)) continue;
    const action = task.task_pending_action ?? task.primary_session_pending_action;
    if (action === "clarification") continue;
    if (task.state === "BLOCKED" || action === "permission") {
      items.push({ kind: "task", key: `task:${task.id}`, at: task.updated_at, task });
    }
  }
  return items
    .map((item, index) => ({ item, index, ms: sinceMs(item.at) }))
    .sort((a, b) => a.ms - b.ms || a.index - b.index)
    .map(({ item }) => item);
}

function representedTaskIds(sources: NeedsYouSources) {
  return new Set([
    ...sources.bundles.map((bundle) => bundle.task_id),
    ...sources.holds.map((hold) => hold.task_id),
    ...sources.failedRows.map((row) => row.task_id),
    ...sources.prTasks.map((task) => task.task_id),
  ]);
}

export function todayBadgeCount(attention: number, sources: NeedsYouSources, ids: string[]) {
  const represented = representedTaskIds(sources);
  return (
    attention +
    sources.failedRows.length +
    sources.holds.length +
    ids.filter((id) => !represented.has(id)).length
  );
}
