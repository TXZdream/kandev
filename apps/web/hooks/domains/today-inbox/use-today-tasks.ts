"use client";

import { useEffect, useRef, useState } from "react";
import { useAppStore } from "@/components/state-provider";
import { listTasksByWorkspace } from "@/lib/api/domains/kanban-api";
import type { Task } from "@/lib/types/http";

const TODAY_PAGE_SIZE = 100;
export type TodayTasksState = {
  status: "loading" | "ready" | "error";
  tasks: Task[];
};
const EMPTY: TodayTasksState = { status: "loading", tasks: [] };

async function readTodayTasks(workspaceId: string, signal: AbortSignal) {
  const tasks = new Map<string, Task>();
  let page = 1;
  let total = Infinity;
  while ((page - 1) * TODAY_PAGE_SIZE < total) {
    signal.throwIfAborted();
    const result = await listTasksByWorkspace(
      workspaceId,
      { page, pageSize: TODAY_PAGE_SIZE, sort: "updated_desc" },
      { init: { signal } },
    );
    const rows = result.tasks ?? [];
    for (const task of rows) {
      if (!tasks.has(task.id)) tasks.set(task.id, task);
    }
    total = Math.min(total, result.total);
    if (rows.length < TODAY_PAGE_SIZE) break;
    page++;
  }
  return [...tasks.values()];
}

/** Task events during a paged read request one trailing refresh without starving the current read. */
export function useTodayTasks(workspaceId: string | null) {
  const revision = useAppStore((s) =>
    workspaceId ? (s.sidebarArchivedTasks?.revisionByWorkspaceId?.[workspaceId] ?? 0) : 0,
  );
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ workspaceId: string; state: TodayTasksState }>();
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
          const tasks = await readTodayTasks(id, signal);
          if (!signal.aborted) setResult({ workspaceId: id, state: { status: "ready", tasks } });
        } catch {
          if (!signal.aborted)
            setResult((current) => ({
              workspaceId: id,
              state: {
                status: "error",
                tasks: current?.workspaceId === id ? current.state.tasks : [],
              },
            }));
        }
      } while (again && !signal.aborted);
      pending = false;
    }
    refresh.current = () => void load(workspaceId);
    return () => controller.abort();
  }, [workspaceId]);

  useEffect(() => {
    if (workspaceId) refresh.current();
  }, [workspaceId, revision, attempt]);
  return {
    state: result && result.workspaceId === workspaceId ? result.state : EMPTY,
    retry: () => setAttempt((value) => value + 1),
  };
}
