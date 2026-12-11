import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

export type ChangeHistoryEntry =
  | { kind: "change"; key: string; at: string; change: WorkspaceChange }
  | { kind: "hold"; key: string; at: string; hold: AssistantHold };

/**
 * Journaled changes and confirmed irreversible actions in one list, newest
 * first. A confirmed action counts from when it ran, not when it was held.
 */
export function mergeChangeHistory(
  changes: WorkspaceChange[],
  confirmedHolds: AssistantHold[],
): ChangeHistoryEntry[] {
  const entries: ChangeHistoryEntry[] = [
    ...changes.map((change) => ({
      kind: "change" as const,
      key: `change:${change.id}`,
      at: change.created_at,
      change,
    })),
    ...confirmedHolds.map((hold) => ({
      kind: "hold" as const,
      key: `hold:${hold.id}`,
      at: hold.resolved_at ?? hold.created_at,
      hold,
    })),
  ];
  return entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.key.localeCompare(a.key));
}
