import type { StateCreator } from "zustand";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import type { AppState } from "../../app-state-types";
import type { WorkspaceChangesSlice, WorkspaceChangesSliceState } from "./types";

export const defaultWorkspaceChangesState: WorkspaceChangesSliceState = {
  workspaceChanges: { bySession: {}, applicationResults: {}, holdsById: {} },
};

type ImmerSet = Parameters<
  StateCreator<AppState, [["zustand/immer", never]], [], WorkspaceChangesSlice>
>[0];

function withApplicationResult(change: WorkspaceChange, result?: "effective" | "failed") {
  if (change.status === "undone" || !result) return change;
  return {
    ...change,
    applying: false,
    apply_failed: result === "failed",
    apply_effective: result === "effective",
  };
}

function recordApplication(set: ImmerSet, id: string, result: "effective" | "failed") {
  set((draft) => {
    const { applicationResults, bySession } = draft.workspaceChanges;
    if (applicationResults[id] === "effective") return;
    applicationResults[id] = result;
    for (const list of Object.values(bySession)) {
      const change = list?.find((item) => item.id === id);
      if (change && change.status !== "undone") {
        change.applying = false;
        change.apply_failed = result === "failed";
        change.apply_effective = result === "effective";
      }
    }
  });
}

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
      const results = draft.workspaceChanges.applicationResults;
      if (change.apply_effective) results[change.id] = "effective";
      if (change.apply_failed && !results[change.id]) results[change.id] = "failed";
      const next = withApplicationResult(change, results[change.id]);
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

  markWorkspaceChangeEffective: (id) => recordApplication(set, id, "effective"),
  markWorkspaceChangeApplyFailed: (id) => recordApplication(set, id, "failed"),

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
