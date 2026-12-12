import { describe, expect, it } from "vitest";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import { createSessionRuntimeSlice } from "./session-runtime-slice";
import type { GitStatusEntry, SessionRuntimeSlice } from "./types";

const ENVIRONMENT = "env-attachment";
const MASTER = "master";
const SECONDARY = "secondary";

function entry(repositoryName: string, modified: string[] = []): GitStatusEntry {
  const files: GitStatusEntry["files"] = {};
  for (const path of modified) files[path] = { path, status: "modified", staged: false };
  return {
    branch: "main",
    remote_branch: null,
    modified,
    added: [],
    deleted: [],
    untracked: [],
    renamed: [],
    ahead: 0,
    behind: 0,
    files,
    timestamp: new Date().toISOString() + Math.random(),
    repository_name: repositoryName,
  };
}

function makeStore() {
  return create<SessionRuntimeSlice>()(immer((set, get) => createSessionRuntimeSlice(set, get)));
}

function seedMultiRepositoryState(store: ReturnType<typeof makeStore>) {
  store.getState().setGitStatus(ENVIRONMENT, entry("", ["root.md"]));
  store.getState().setGitStatus(ENVIRONMENT, entry(MASTER, ["master.md"]));
  store.getState().setGitStatus(ENVIRONMENT, entry(SECONDARY, ["secondary.md"]));
  store.getState().setGitStatusRefresh(ENVIRONMENT, "", {
    state: "unavailable",
    error_code: "repository_unavailable",
  });
  store.getState().setGitStatusRefresh(ENVIRONMENT, SECONDARY, {
    state: "unavailable",
    error_code: "details_unavailable",
  });
  store.getState().setGitStatusRefresh(ENVIRONMENT, undefined, {
    state: "unavailable",
    error_code: "status_unavailable",
    request_id: "git-refresh-settled",
  });
}

describe("git status inventory reconciliation", () => {
  it("does not retire anything for a generation that already advanced", () => {
    const store = makeStore();
    seedMultiRepositoryState(store);
    store.getState().invalidateGitStatusInventory(ENVIRONMENT);

    const applied = store.getState().reconcileGitStatusInventory(ENVIRONMENT, 0, []);

    expect(applied).toBe(false);
    expect(Object.keys(store.getState().gitStatus.byEnvironmentRepo[ENVIRONMENT]).sort()).toEqual([
      "",
      MASTER,
      SECONDARY,
    ]);
  });
});

describe("legacy git status retirement", () => {
  it("removes the unnamed refresh failure with the retired snapshot", () => {
    const store = makeStore();
    store.getState().registerSessionEnvironment("session-attachment", ENVIRONMENT);
    seedMultiRepositoryState(store);

    store.getState().clearLegacyGitStatusEntry("session-attachment");

    const state = store.getState();
    expect(state.gitStatus.byEnvironmentRepo[ENVIRONMENT]?.[""]).toBeUndefined();
    expect(state.gitStatus.refreshByEnvironmentRepo?.[ENVIRONMENT]?.[""]).toBeUndefined();
    expect(state.gitStatus.refreshByEnvironmentRepo?.[ENVIRONMENT]?.[SECONDARY]).toBeDefined();
    expect(state.gitStatus.refreshByEnvironmentId?.[ENVIRONMENT]).toBeUndefined();
    expect(state.gitStatus.byEnvironmentRepo[ENVIRONMENT]?.[MASTER]).toBeDefined();
  });
});
