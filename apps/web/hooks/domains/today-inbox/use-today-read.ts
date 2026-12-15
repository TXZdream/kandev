import { useEffect, useRef, useState } from "react";
import { useAppStore } from "@/components/state-provider";
import { useForegroundRefresh } from "@/hooks/use-foreground-refresh";

const EMPTY: never[] = [];
/** Task events during a paged read request one trailing refresh without starving the current read. */
export function useTodayRead<T>(
  workspaceId: string | null,
  read: (id: string, signal: AbortSignal) => Promise<T[]>,
) {
  const revision = useAppStore((s) =>
    workspaceId ? (s.sidebarArchivedTasks?.revisionByWorkspaceId?.[workspaceId] ?? 0) : 0,
  );
  const actions = useAppStore((s) => s.needsYouInbox.refreshTick);
  const connected = useAppStore((s) => s.connection.status === "connected");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    workspaceId: string;
    state: { status: "ready" | "error"; rows: T[] };
  }>();
  const refresh = useRef<() => void>(() => {});

  useEffect(() => {
    if (!workspaceId) return;
    const controller = new AbortController();
    const { signal } = controller;
    let pending = false;
    let again = false;
    async function load(id: string) {
      if (signal.aborted) return;
      if (pending) {
        again = true;
        return;
      }
      pending = true;
      do {
        again = false;
        try {
          const rows = await read(id, signal);
          if (!signal.aborted) setResult({ workspaceId: id, state: { status: "ready", rows } });
        } catch {
          if (!signal.aborted)
            setResult((current) => ({
              workspaceId: id,
              state: {
                status: "error",
                rows: current?.workspaceId === id ? current.state.rows : [],
              },
            }));
        }
      } while (again && !signal.aborted);
      pending = false;
    }
    refresh.current = () => void load(workspaceId);
    return () => controller.abort();
  }, [workspaceId, read]);

  useEffect(() => {
    if (workspaceId) refresh.current();
  }, [workspaceId, revision, attempt, actions, connected, read]);
  useForegroundRefresh(() => refresh.current(), !!workspaceId, workspaceId);
  const state = result?.workspaceId === workspaceId ? result?.state : undefined;
  return {
    status: state?.status ?? ("loading" as const),
    rows: state?.rows ?? EMPTY,
    retry: () => setAttempt((value) => value + 1),
  };
}
