import { useCallback, useEffect, useState } from "react";
import { listConfirmedAssistantHolds } from "@/lib/api/domains/assistant-hold-api";
import { listWorkspaceChanges } from "@/lib/api/domains/workspace-change-api";
import { mergeChangeHistory, type ChangeHistoryEntry } from "@/lib/today-inbox/change-history";

export type ChangeHistoryState =
  | { status: "loading"; entries: ChangeHistoryEntry[] }
  | { status: "ready"; entries: ChangeHistoryEntry[] }
  | { status: "error"; entries: ChangeHistoryEntry[] };

/** Loads the workspace's change history: journaled changes and confirmed actions. */
export function useChangeHistory(workspaceId: string | null | undefined) {
  const [state, setState] = useState<ChangeHistoryState>({ status: "loading", entries: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    setState((current) => ({ status: "loading", entries: current.entries }));
    Promise.all([listWorkspaceChanges(workspaceId), listConfirmedAssistantHolds(workspaceId)])
      .then(([changes, holds]) => {
        if (!cancelled) setState({ status: "ready", entries: mergeChangeHistory(changes, holds) });
      })
      .catch(() => {
        if (!cancelled) setState((current) => ({ status: "error", entries: current.entries }));
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, retry };
}
