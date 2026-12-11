import { useCallback } from "react";
import { useAppStoreApi } from "@/components/state-provider";
import { PLAN_PANEL_ID, useTaskThreadPanelStore } from "@/lib/state/task-thread-panel-store";

/** Shows or hides the Task Thread plan panel for the task that owns `sessionId`. */
export function usePlanPanelVisibility(sessionId: string | null) {
  const store = useAppStoreApi();
  return useCallback(
    (visible: boolean) => {
      if (!sessionId) return;
      const taskId = store.getState().taskSessions.items[sessionId]?.task_id;
      if (!taskId) return;
      const panels = useTaskThreadPanelStore.getState();
      if (visible) panels.openPanel(taskId, PLAN_PANEL_ID);
      else panels.closePanel(taskId, PLAN_PANEL_ID);
    },
    [sessionId, store],
  );
}
