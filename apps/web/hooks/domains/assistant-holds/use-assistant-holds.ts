import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppStore, useAppStoreApi } from "@/components/state-provider";
import { ApiError } from "@/lib/api/client";
import { listOpenAssistantHolds, resolveAssistantHold } from "@/lib/api/domains/assistant-hold-api";
import type { AssistantHold } from "@/lib/types/assistant-hold";

/** Loads the workspace's open holds once per workspace; events keep them live. */
export function useLoadOpenAssistantHolds(workspaceId: string | null | undefined) {
  const store = useAppStoreApi();
  const connected = useAppStore((state) => state.connection.status === "connected");
  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    const atRequest = store.getState().workspaceChanges.holdsById;
    listOpenAssistantHolds(workspaceId)
      .then((holds) => {
        if (!cancelled) store.getState().setOpenAssistantHolds(workspaceId, holds, atRequest);
      })
      .catch(() => {
        // Holds still arrive through events; a failed list only delays older ones.
      });
    return () => {
      cancelled = true;
    };
  }, [store, workspaceId, connected]);
}

/** Open holds, oldest first, filtered by workspace and optionally by conversation. */
export function useOpenAssistantHolds(
  workspaceId: string | null | undefined,
  sessionId?: string,
): AssistantHold[] {
  const holdsById = useAppStore((state) => state.workspaceChanges.holdsById);
  return useMemo(
    () =>
      Object.values(holdsById)
        .filter(
          (hold): hold is AssistantHold =>
            !!hold &&
            hold.status === "held" &&
            hold.workspace_id === workspaceId &&
            (sessionId === undefined || hold.session_id === sessionId),
        )
        .sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [holdsById, sessionId, workspaceId],
  );
}

/** The latest state of one hold, so a card can show its outcome after resolving. */
export function useAssistantHold(holdId: string): AssistantHold | undefined {
  return useAppStore((state) => state.workspaceChanges.holdsById[holdId]);
}

/** Confirms or cancels one hold and records the outcome in the store. */
export function useResolveAssistantHold(hold: AssistantHold) {
  const store = useAppStoreApi();
  const [pending, setPending] = useState<"confirm" | "cancel" | null>(null);
  const [failure, setFailure] = useState<"forbidden" | "failed" | null>(null);

  const resolve = useCallback(
    async (decision: "confirm" | "cancel") => {
      setPending(decision);
      setFailure(null);
      try {
        const resolved = await resolveAssistantHold(hold.workspace_id, hold.id, decision);
        store.getState().upsertAssistantHold(resolved);
        return resolved;
      } catch (error) {
        setFailure(error instanceof ApiError && error.status === 403 ? "forbidden" : "failed");
        return null;
      } finally {
        setPending(null);
      }
    },
    [hold.id, hold.workspace_id, store],
  );

  return { resolve, pending, failure };
}
