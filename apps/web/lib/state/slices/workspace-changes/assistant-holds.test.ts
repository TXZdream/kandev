import { describe, expect, it } from "vitest";
import { createStore } from "zustand/vanilla";
import { immer } from "zustand/middleware/immer";
import type { AppState } from "../../app-state-types";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import { createWorkspaceChangesSlice } from "./workspace-changes-slice";

function makeStore() {
  return createStore<AppState>()(
    immer((set) => createWorkspaceChangesSlice(set) as unknown as AppState),
  );
}

function hold(overrides: Partial<AssistantHold>): AssistantHold {
  return {
    id: "h1",
    workspace_id: "ws",
    session_id: "s1",
    task_id: "t1",
    action: "mcp.delete_task",
    summary: "Delete task",
    affected: [{ kind: "task", id: "task-9", name: "Old spike" }],
    status: "held",
    created_at: "2026-12-10T09:00:00Z",
    ...overrides,
  };
}

describe("assistant holds", () => {
  it("never reopens a resolved hold from a late event", () => {
    const store = makeStore();
    store.getState().upsertAssistantHold(hold({}));
    store.getState().upsertAssistantHold(hold({ status: "confirmed" }));
    store.getState().upsertAssistantHold(hold({}));
    expect(store.getState().workspaceChanges.holdsById.h1?.status).toBe("confirmed");
  });

  it("replaces only the workspace's open holds with the server list", () => {
    const store = makeStore();
    store.getState().upsertAssistantHold(hold({ id: "stale" }));
    store.getState().upsertAssistantHold(hold({ id: "done", status: "cancelled" }));
    store.getState().upsertAssistantHold(hold({ id: "other", workspace_id: "ws-2" }));
    const snapshot = store.getState().workspaceChanges.holdsById;
    store.getState().upsertAssistantHold(hold({ id: "live" }));
    store
      .getState()
      .setOpenAssistantHolds("ws", [hold({ id: "fresh" }), hold({ id: "done" })], snapshot);
    const byId = store.getState().workspaceChanges.holdsById;
    expect(Object.keys(byId).sort()).toEqual(["done", "fresh", "live", "other"]);
    expect(byId.done?.status).toBe("cancelled");
  });
});
