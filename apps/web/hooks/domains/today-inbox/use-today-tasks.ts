"use client";

import { useEffect, useState } from "react";
import { useAppStore } from "@/components/state-provider";
import { listTasksByWorkspace } from "@/lib/api/domains/kanban-api";
import type { Task } from "@/lib/types/http";

/** Enough recent tasks to cover a day of running and finished work. */
const TODAY_PAGE_SIZE = 100;

export type TodayTasksState =
  | { status: "loading"; tasks: Task[] }
  | { status: "ready"; tasks: Task[] }
  | { status: "error"; tasks: Task[] };

/**
 * Recently updated tasks for the Today Inbox. Every task event bumps the
 * workspace's sidebar query revision, so refetching on it keeps the groups
 * live without a second subscription.
 */
export function useTodayTasks(workspaceId: string | null): {
  state: TodayTasksState;
  retry: () => void;
} {
  const revision = useAppStore((s) =>
    workspaceId ? (s.sidebarArchivedTasks?.revisionByWorkspaceId?.[workspaceId] ?? 0) : 0,
  );
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<TodayTasksState>({ status: "loading", tasks: [] });

  useEffect(() => {
    if (!workspaceId) return;
    const controller = new AbortController();
    listTasksByWorkspace(
      workspaceId,
      { pageSize: TODAY_PAGE_SIZE, sort: "updated_desc" },
      { init: { signal: controller.signal } },
    )
      .then((response) => setState({ status: "ready", tasks: response.tasks ?? [] }))
      .catch(() => {
        if (!controller.signal.aborted) {
          setState((current) => ({ status: "error", tasks: current.tasks }));
        }
      });
    return () => controller.abort();
  }, [workspaceId, revision, attempt]);

  return { state, retry: () => setAttempt((current) => current + 1) };
}
