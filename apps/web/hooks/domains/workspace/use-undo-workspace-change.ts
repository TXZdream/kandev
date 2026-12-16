import { useCallback, useState } from "react";
import { useAppStoreApi } from "@/components/state-provider";
import { undoWorkspaceChange } from "@/lib/api/domains/workspace-change-api";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

type UndoResult = Awaited<ReturnType<typeof undoWorkspaceChange>>;

function undoneChange(change: WorkspaceChange, result: UndoResult): WorkspaceChange | null {
  if (result.status === "undone") return result.change;
  if (result.status === "already-undone") return { ...change, status: "undone" };
  return null;
}

export type UndoFeedback = "conflict" | "conflict-external" | "forbidden" | "failed" | null;

/**
 * Undoes one journaled change and records the outcome in the store. Changes
 * made outside a conversation are not kept in the store, so `onUpdated` lets
 * their owner track the new status.
 */
export function useUndoWorkspaceChange(
  change: WorkspaceChange,
  onUpdated?: (change: WorkspaceChange) => void,
) {
  const store = useAppStoreApi();
  const [pending, setPending] = useState(false);
  const [blocking, setBlocking] = useState<WorkspaceChange | null>(null);
  const [feedback, setFeedback] = useState<UndoFeedback>(null);

  const undo = useCallback(async () => {
    setPending(true);
    setFeedback(null);
    setBlocking(null);
    try {
      const result = await undoWorkspaceChange(change.workspace_id, change.id);
      const updated = undoneChange(change, result);
      if (updated) {
        store.getState().upsertWorkspaceChange(updated);
        onUpdated?.(updated);
      } else if (result.status === "forbidden") {
        setFeedback("forbidden");
      } else if (result.status === "conflict") {
        setBlocking(result.blocking);
        setFeedback(result.blocking ? "conflict" : "conflict-external");
      }
    } catch {
      setFeedback("failed");
    } finally {
      setPending(false);
    }
  }, [change, onUpdated, store]);

  return { undo, pending, feedback, blocking };
}
