"use client";

import { useCallback } from "react";
import { useAppStoreApi } from "@/components/state-provider";
import { PLAN_PANEL_ID, useTaskThreadPanelStore } from "@/lib/state/task-thread-panel-store";

/** Opens the active task's plan beside the Task Thread. */
export function usePanelActions() {
  const store = useAppStoreApi();
  const openPanel = useTaskThreadPanelStore((state) => state.openPanel);
  const addPlan = useCallback(() => {
    const taskId = store.getState().tasks.activeTaskId;
    if (taskId) openPanel(taskId, PLAN_PANEL_ID);
  }, [store, openPanel]);
  return { addPlan };
}
