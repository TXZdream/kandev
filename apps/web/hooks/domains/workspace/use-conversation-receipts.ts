import { useEffect } from "react";
import { useAppStore, useAppStoreApi } from "@/components/state-provider";
import { listWorkspaceChanges } from "@/lib/api/domains/workspace-change-api";

/** Fill the gap before the live subscription starts or after a reconnect. */
export function useConversationReceipts(
  workspaceId: string | null | undefined,
  sessionId: string,
  limit: number,
) {
  const store = useAppStoreApi();
  const connected = useAppStore((state) => state.connection.status === "connected");
  useEffect(() => {
    if (!workspaceId || !sessionId) return;
    let cancelled = false;
    listWorkspaceChanges(workspaceId, limit, sessionId)
      .then((changes) => {
        if (cancelled) return;
        for (const change of changes) {
          if (change.workspace_id === workspaceId && change.session_id === sessionId) {
            store.getState().upsertWorkspaceChange(change);
          }
        }
      })
      .catch(() => {
        // Live receipts remain available if the history read fails.
      });
    return () => {
      cancelled = true;
    };
  }, [store, workspaceId, sessionId, limit, connected]);
}
