import { beforeEach, describe, expect, it } from "vitest";
import {
  BACKGROUND_WORK_PANEL_ID,
  PLAN_PANEL_ID,
  useTaskThreadPanelStore,
} from "./task-thread-panel-store";

beforeEach(() => useTaskThreadPanelStore.setState({ openPanelByTaskId: {} }));

describe("task thread panel store", () => {
  it("keeps one open panel per task and closes only that task's panel", () => {
    const { openPanel, closePanel } = useTaskThreadPanelStore.getState();
    openPanel("t1", PLAN_PANEL_ID);
    openPanel("t2", BACKGROUND_WORK_PANEL_ID);
    openPanel("t1", "plugin:p:panel");
    closePanel("t2");

    expect(useTaskThreadPanelStore.getState().openPanelByTaskId).toEqual({ t1: "plugin:p:panel" });
  });

  it("closes a named panel only while it is the open one", () => {
    const { openPanel, closePanel } = useTaskThreadPanelStore.getState();
    openPanel("t1", BACKGROUND_WORK_PANEL_ID);
    closePanel("t1", PLAN_PANEL_ID);
    expect(useTaskThreadPanelStore.getState().openPanelByTaskId).toEqual({
      t1: BACKGROUND_WORK_PANEL_ID,
    });

    closePanel("t1", BACKGROUND_WORK_PANEL_ID);
    expect(useTaskThreadPanelStore.getState().openPanelByTaskId).toEqual({});
  });
});
