"use client";

import { useMemo } from "react";
import { useAppStore } from "@/components/state-provider";
import {
  buildTaskFromKanban,
  mergeBaseWithKanban,
  resolveLatestTaskProjection,
} from "@/components/task/task-page-content-helpers";
import type { Task } from "@/lib/types/http";

/**
 * The loaded task with the board state that arrived since the read: title,
 * stage, state, and the primary session the outcome is derived from.
 */
export function useLiveTask(task: Task): Task {
  const row = useAppStore(
    (state) =>
      state.taskOverview.byId[task.id] ??
      resolveLatestTaskProjection(task.id, state.kanban.tasks, state.kanbanMulti.snapshots),
  );
  return useMemo(() => {
    const merged = mergeBaseWithKanban(task, row);
    if (!row || merged === task) return task;
    const live = buildTaskFromKanban(row);
    return {
      ...merged,
      primary_session_id: live.primary_session_id ?? task.primary_session_id,
      primary_session_pending_action: live.primary_session_pending_action,
      task_pending_action: live.task_pending_action,
      status_summary: live.status_summary ?? task.status_summary,
    };
  }, [task, row]);
}
