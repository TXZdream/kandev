import type { StateCreator } from "zustand";
import type { AppState } from "../../app-state-types";
import type { WorkspaceChangesSlice, WorkspaceChangesSliceState } from "./types";

export const defaultWorkspaceChangesState: WorkspaceChangesSliceState = {
  workspaceChanges: { bySession: {}, effectiveIds: {}, holdsById: {} },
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
      const next = draft.workspaceChanges.effectiveIds[change.id]
        ? { ...change, applying: false }
        : change;
      if (index >= 0) {
        if (list[index].applying && next.status === "applied" && next.applying === undefined)
          return;
        list[index] = next;
      } else {
        list.push(next);
        list.sort(
          (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id),
        );
      }
      draft.workspaceChanges.bySession[sessionId] = list;
    }),

  markWorkspaceChangeEffective: (changeId) =>
    set((draft) => {
      draft.workspaceChanges.effectiveIds[changeId] = true;
      for (const list of Object.values(draft.workspaceChanges.bySession)) {
        const change = list?.find((item) => item.id === changeId);
        if (change) change.applying = false;
      }
    }),

  upsertAssistantHold: (hold) =>
    set((draft) => {
      const current = draft.workspaceChanges.holdsById[hold.id];
      // A resolved hold never reopens from a late or replayed event.
      if (current && current.status !== "held" && hold.status === "held") return;
      draft.workspaceChanges.holdsById[hold.id] = hold;
    }),

  setOpenAssistantHolds: (workspaceId, holds, atRequest) =>
    set((draft) => {
      const byId = draft.workspaceChanges.holdsById;
      // A hold delivered while the list was in flight is newer than its snapshot.
      for (const id of Object.keys(atRequest)) {
        const hold = byId[id];
        if (hold?.workspace_id === workspaceId && hold.status === "held") delete byId[id];
      }
      for (const hold of holds) {
        const current = byId[hold.id];
        if (hold.workspace_id === workspaceId && !current) byId[hold.id] = hold;
      }
    }),
});
