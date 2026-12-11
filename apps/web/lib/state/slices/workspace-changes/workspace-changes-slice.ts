import type { StateCreator } from "zustand";
import type { AppState } from "../../app-state-types";
import type { WorkspaceChangesSlice, WorkspaceChangesSliceState } from "./types";

export const defaultWorkspaceChangesState: WorkspaceChangesSliceState = {
  workspaceChanges: { bySession: {}, holdsById: {} },
};

type ImmerSet = Parameters<
  StateCreator<AppState, [["zustand/immer", never]], [], WorkspaceChangesSlice>
>[0];

export const createWorkspaceChangesSlice = (set: ImmerSet): WorkspaceChangesSlice => ({
  ...defaultWorkspaceChangesState,

  upsertWorkspaceChange: (change) =>
    set((draft) => {
      const sessionId = change.session_id;
      if (!sessionId) return;
      const list = draft.workspaceChanges.bySession[sessionId] ?? [];
      const index = list.findIndex((item) => item.id === change.id);
      // An undone change never returns to applied.
      if (index >= 0 && list[index].status === "undone") return;
      if (index >= 0) list[index] = change;
      else list.push(change);
      draft.workspaceChanges.bySession[sessionId] = list;
    }),

  upsertAssistantHold: (hold) =>
    set((draft) => {
      const current = draft.workspaceChanges.holdsById[hold.id];
      // A resolved hold never reopens from a late or replayed event.
      if (current && current.status !== "held" && hold.status === "held") return;
      draft.workspaceChanges.holdsById[hold.id] = hold;
    }),

  setOpenAssistantHolds: (workspaceId, holds) =>
    set((draft) => {
      const byId = draft.workspaceChanges.holdsById;
      for (const [id, hold] of Object.entries(byId)) {
        if (hold?.workspace_id === workspaceId && hold.status === "held") delete byId[id];
      }
      for (const hold of holds) {
        const current = byId[hold.id];
        if (!current || current.status === "held") byId[hold.id] = hold;
      }
    }),
});
