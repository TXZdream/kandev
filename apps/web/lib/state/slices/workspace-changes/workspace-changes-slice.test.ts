import { describe, expect, it } from "vitest";
import { createStore } from "zustand/vanilla";
import { immer } from "zustand/middleware/immer";
import type { AppState } from "../../app-state-types";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { createWorkspaceChangesSlice } from "./workspace-changes-slice";

function makeStore() {
  return createStore<AppState>()(
    immer((set) => createWorkspaceChangesSlice(set) as unknown as AppState),
  );
}

function change(overrides: Partial<WorkspaceChange>): WorkspaceChange {
  return {
    id: "c1",
    workspace_id: "ws",
    actor_user_id: "u",
    session_id: "s1",
    source: "assistant",
    kind: "workflow_step.update",
    container_id: "wf",
    resource_id: "step",
    before: {},
    after: {},
    status: "applied",
    created_at: "2026-12-10T09:00:00Z",
    ...overrides,
  };
}

describe("workspace changes slice", () => {
  it("keeps changes per conversation and never reverts an undo", () => {
    const store = makeStore();
    store.getState().upsertWorkspaceChange(change({}));
    store.getState().upsertWorkspaceChange(change({ id: "c2" }));
    store.getState().upsertWorkspaceChange(change({ status: "undone" }));
    store.getState().upsertWorkspaceChange(change({}));
    store.getState().upsertWorkspaceChange(change({ id: "no-session", session_id: undefined }));

    const list = store.getState().workspaceChanges.bySession.s1 ?? [];
    expect(list.map((item) => [item.id, item.status])).toEqual([
      ["c1", "undone"],
      ["c2", "applied"],
    ]);
  });

  it("merges older receipts behind live changes and preserves outstanding acknowledgements", () => {
    const store = makeStore();
    const live = change({ id: "live", applying: true, created_at: "2026-12-10T10:00:00Z" });
    store.getState().upsertWorkspaceChange(live);
    store.getState().upsertWorkspaceChange({ ...live, applying: undefined });
    store.getState().upsertWorkspaceChange(change({}));
    const list = store.getState().workspaceChanges.bySession.s1 ?? [];
    expect(list.map((item) => item.id)).toEqual(["c1", "live"]);
    expect(list[1].applying).toBe(true);
  });

  it("ends the applying state when the change takes effect, even before it arrives", () => {
    const store = makeStore();
    store.getState().upsertWorkspaceChange(change({ applying: true }));
    store.getState().markWorkspaceChangeEffective("c1");
    store.getState().markWorkspaceChangeEffective("c2");
    store.getState().upsertWorkspaceChange(change({ id: "c2", applying: true }));

    const list = store.getState().workspaceChanges.bySession.s1 ?? [];
    expect(list.map((item) => [item.id, item.applying])).toEqual([
      ["c1", false],
      ["c2", false],
    ]);
  });
});

it("preserves a failed application across late receipts until a successful retry", () => {
  const store = makeStore();
  const state = store.getState;
  state().markWorkspaceChangeApplyFailed("c1");
  state().upsertWorkspaceChange(change({ applying: true }));
  const receipt = () => state().workspaceChanges.bySession.s1?.[0];
  expect(receipt()).toMatchObject({ apply_failed: true, applying: false });
  state().markWorkspaceChangeEffective("c1");
  state().markWorkspaceChangeApplyFailed("c1");
  state().upsertWorkspaceChange(change({ apply_failed: true }));
  expect(receipt()).toMatchObject({ apply_failed: false, applying: false });
  state().upsertWorkspaceChange(change({ status: "undone" }));
  expect(receipt()?.status).toBe("undone");
});

it("recovers a missed acknowledgement from history despite stale events", () => {
  const state = makeStore().getState;
  state().upsertWorkspaceChange(change({ applying: true }));
  state().markWorkspaceChangeApplyFailed("c1");
  state().upsertWorkspaceChange(change({ apply_effective: true }));
  state().upsertWorkspaceChange(change({ applying: true }));
  expect(state().workspaceChanges.applicationResults.c1).toBe("effective");
  expect(state().workspaceChanges.bySession.s1?.[0]).toMatchObject({
    applying: false,
    apply_failed: false,
    apply_effective: true,
  });
});
