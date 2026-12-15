"use client";

import { useTodayRead } from "./use-today-read";
import { listTasksByWorkspace } from "@/lib/api/domains/kanban-api";
import type { Task } from "@/lib/types/http";

const TODAY_PAGE_SIZE = 100;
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

export function useTodayTasks(workspaceId: string | null) {
  const { status, rows, retry } = useTodayRead(workspaceId, readTodayTasks);
  return { state: { status, tasks: rows }, retry };
}
