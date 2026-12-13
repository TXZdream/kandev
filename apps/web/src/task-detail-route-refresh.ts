"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore, useAppStoreApi } from "@/components/state-provider";
import { useTaskRouteSessionHydrated } from "@/components/task/task-route-session-hydration";
import { FOREGROUND_EVENT_COALESCE_MS, useForegroundRefresh } from "@/hooks/use-foreground-refresh";
import { readTaskNavigationIdentity } from "@/lib/state/task-navigation-reads";
import type { Task } from "@/lib/types/http";

type ReadOptions = NonNullable<Parameters<typeof readTaskNavigationIdentity>[2]>;

/**
 * Keeps the open task's shared navigation read current after foreground returns and
 * reconnects. Returns the task those later reads found, a refresh, and the explicit
 * Retry that may restart an exhausted read.
 */
export function useTaskDetailRouteRefresh(taskId: string | null) {
  const store = useAppStoreApi();
  const routeReady = useTaskRouteSessionHydrated();
  const connectionStatus = useAppStore((state) => state.connection.status);
  const [latest, setLatest] = useState<Task | null>(null);
  const read = useCallback(
    (options: ReadOptions) => {
      if (!taskId) return Promise.resolve();
      return readTaskNavigationIdentity(store, taskId, { refresh: true, ...options }).then(
        (identity) => setLatest(identity.task),
        () => undefined,
      );
    },
    [store, taskId],
  );
  const episodeRef = useRef<{ startedAt: number; token: object } | null>(null);
  const refreshFromForeground = useCallback(() => {
    const now = Date.now();
    let episode = episodeRef.current;
    if (!episode || now - episode.startedAt >= FOREGROUND_EVENT_COALESCE_MS) {
      episode = { startedAt: now, token: {} };
      episodeRef.current = episode;
    }
    return read({ foregroundRecoveryEpisode: episode.token });
  }, [read]);
  useForegroundRefresh(refreshFromForeground, routeReady && Boolean(taskId), taskId);
  useReconnectRefresh(connectionStatus, routeReady, refreshFromForeground);
  return {
    task: latest?.id === taskId ? latest : null,
    refresh: useCallback(() => void read({}), [read]),
    retry: useCallback(() => void read({ manualRetry: true }), [read]),
  };
}

function useReconnectRefresh(
  connectionStatus: string,
  routeReady: boolean,
  refresh: () => Promise<void>,
) {
  const previousStatus = useRef(connectionStatus);
  const refreshPending = useRef(false);
  useEffect(() => {
    const reconnected = previousStatus.current !== "connected" && connectionStatus === "connected";
    previousStatus.current = connectionStatus;
    if (reconnected) refreshPending.current = true;
    if (connectionStatus === "connected" && routeReady && refreshPending.current) {
      refreshPending.current = false;
      void refresh();
    }
  }, [connectionStatus, routeReady, refresh]);
}
