import { create } from "zustand";

/**
 * Which Task Thread side panel (plan, background work, or a plugin task panel)
 * is open for each task. Panels open beside the thread, so chat surfaces and
 * plugins request a panel by id and the thread header renders it.
 */
type TaskThreadPanelStore = {
  openPanelByTaskId: Record<string, string>;
  openPanel: (taskId: string, panelId: string) => void;
  /** Closes the task's open panel, or only `panelId` when given. */
  closePanel: (taskId: string, panelId?: string) => void;
};

export const useTaskThreadPanelStore = create<TaskThreadPanelStore>((set) => ({
  openPanelByTaskId: {},
  openPanel: (taskId, panelId) =>
    set((state) => ({ openPanelByTaskId: { ...state.openPanelByTaskId, [taskId]: panelId } })),
  closePanel: (taskId, panelId) =>
    set((state) => {
      const open = state.openPanelByTaskId[taskId];
      if (open === undefined || (panelId !== undefined && open !== panelId)) return state;
      const next = { ...state.openPanelByTaskId };
      delete next[taskId];
      return { openPanelByTaskId: next };
    }),
}));

export const PLAN_PANEL_ID = "plan";
export const BACKGROUND_WORK_PANEL_ID = "background-work";
