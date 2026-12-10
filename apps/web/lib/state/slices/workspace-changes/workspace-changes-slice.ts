import type { StateCreator } from "zustand";
import type { AppState } from "../../app-state-types";
import type { WorkspaceChangesSlice, WorkspaceChangesSliceState } from "./types";

export const defaultWorkspaceChangesState: WorkspaceChangesSliceState = {
  workspaceChanges: { bySession: {} },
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
});
