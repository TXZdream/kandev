import { useCallback, useState } from "react";
import { useAppStoreApi } from "@/components/state-provider";
import { undoWorkspaceChange } from "@/lib/api/domains/workspace-change-api";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

export type UndoFeedback = "conflict" | "conflict-external" | "failed" | null;

/** Undoes one journaled change and records the outcome in the store. */
export function useUndoWorkspaceChange(change: WorkspaceChange) {
  const store = useAppStoreApi();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<UndoFeedback>(null);

  const undo = useCallback(async () => {
    setPending(true);
    setFeedback(null);
    try {
      const result = await undoWorkspaceChange(change.workspace_id, change.id);
      if (result.status === "undone") store.getState().upsertWorkspaceChange(result.change);
      else if (result.status === "already-undone")
        store.getState().upsertWorkspaceChange({ ...change, status: "undone" });
      else setFeedback(result.blocking ? "conflict" : "conflict-external");
    } catch {
      setFeedback("failed");
    } finally {
      setPending(false);
    }
  }, [change, store]);

  return { undo, pending, feedback };
}
