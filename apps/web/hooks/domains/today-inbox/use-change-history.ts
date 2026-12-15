import { useEffect, useState } from "react";
import { listChangeHistory } from "@/lib/api/domains/workspace-change-api";
import type { ChangeHistoryPage } from "@/lib/today-inbox/change-history";

type ChangeHistoryState = ChangeHistoryPage & {
  status: "loading" | "ready" | "error";
};

/** WorkspaceHistory is keyed by workspace. A retry keeps the rows and the
 * continuation from the last successful request together. */
export function useChangeHistory(workspaceId: string | null | undefined) {
  const [state, setState] = useState<ChangeHistoryState>({ status: "loading", entries: [] });
  const [request, setRequest] = useState<{ before?: string }>({});

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    listChangeHistory(workspaceId, request.before)
      .then((page) => {
        if (cancelled) return;
        setState((current) => ({
          status: "ready",
          entries: request.before ? [...current.entries, ...page.entries] : page.entries,
          next: page.next,
        }));
      })
      .catch(() => {
        if (!cancelled) setState((current) => ({ ...current, status: "error" }));
      });
    return () => {
      cancelled = true;
    };
  }, [request, workspaceId]);

  function load() {
    setState((current) => ({ ...current, status: "loading" }));
    setRequest({ before: state.next });
  }
  return { state, load };
}
