import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { ClarificationInboxBundle } from "@/lib/types/clarification-inbox";
import type { FailedInboxRow } from "@/lib/types/failed-inbox";
import type { PRAttentionTask } from "@/lib/types/pr-attention";

export type NeedsYouItem =
  | { kind: "clarification"; key: string; at?: string; bundle: ClarificationInboxBundle }
  | { kind: "hold"; key: string; at?: string; hold: AssistantHold }
  | { kind: "failed"; key: string; at?: string; row: FailedInboxRow }
  | { kind: "pr"; key: string; at?: string; task: PRAttentionTask };

export type NeedsYouSources = {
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
  return items
    .map((item, index) => ({ item, index, ms: sinceMs(item.at) }))
    .sort((a, b) => a.ms - b.ms || a.index - b.index)
    .map(({ item }) => item);
}
