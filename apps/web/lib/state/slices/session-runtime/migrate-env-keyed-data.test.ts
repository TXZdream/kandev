import { describe, it, expect } from "vitest";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import { createSessionRuntimeSlice } from "./session-runtime-slice";
import { createSessionSlice } from "../session/session-slice";
import type { SessionRuntimeSlice } from "./types";
import type { SessionSlice } from "../session/types";
import { sessionId as toSessionId, taskId as toTaskId } from "@/lib/types/ids";

function makeStore() {
  return create<SessionRuntimeSlice>()(immer(createSessionRuntimeSlice));
}

type CombinedSlice = SessionRuntimeSlice & SessionSlice;

function makeCombinedStore() {
  return create<CombinedSlice>()(
    immer((set) => ({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(createSessionSlice as any)(set),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(createSessionRuntimeSlice as any)(set),
    })),
  );
}

// eslint-disable-next-line max-lines-per-function -- migration cases share one state fixture.
describe("registerSessionEnvironment — migrateEnvKeyedData", () => {
  it("migrates data from sessionId key to environmentId key", () => {
    const store = makeStore();

    // Simulate data arriving under the fallback sessionId key
    store.getState().setGitStatus("sess-1", { branch: "main" } as never);
    store.getState().appendShellOutput("sess-1", "hello");

    // Register the environment mapping
    store.getState().registerSessionEnvironment("sess-1", "env-1");

    const state = store.getState();
    // Data should now live under the environmentId key
    expect(state.gitStatus.byEnvironmentId["env-1"]).toEqual({ branch: "main", files: {} });
    expect(state.shell.outputs["env-1"]).toBe("hello");
    // sessionId key should be cleaned up
    expect(state.gitStatus.byEnvironmentId["sess-1"]).toBeUndefined();
    expect(state.shell.outputs["sess-1"]).toBeUndefined();
  });

  it("does not clobber pre-existing environmentId data", () => {
    const store = makeStore();

    // Data already stored under the environmentId key
    store.getState().registerSessionEnvironment("other-sess", "env-1");
    store.getState().appendShellOutput("other-sess", "existing");

    // Stale data under sessionId from before mapping was known
    store.getState().setGitStatus("sess-2", { branch: "stale" } as never);

    // A different session wrote output under its own fallback key
    store.setState((draft) => {
      draft.shell.outputs["sess-2"] = "orphan";
    });

    // Register: sess-2 maps to env-1 (which already has output)
    store.getState().registerSessionEnvironment("sess-2", "env-1");

    const state = store.getState();
    // Output: pre-existing env-1 data preserved, orphaned sess-2 key deleted
    expect(state.shell.outputs["env-1"]).toBe("existing");
    expect(state.shell.outputs["sess-2"]).toBeUndefined();
    // Git status: no env-1 data existed, so sess-2 data migrated
    expect(state.gitStatus.byEnvironmentId["env-1"]).toEqual({ branch: "stale", files: {} });
    expect(state.gitStatus.byEnvironmentId["sess-2"]).toBeUndefined();
  });

  it("no-ops when sessionId equals environmentId", () => {
    const store = makeStore();

    store.getState().appendShellOutput("local-1", "abc");

    store.getState().registerSessionEnvironment("local-1", "local-1");

    const state = store.getState();
    // Data stays under the same key
    expect(state.shell.outputs["local-1"]).toBe("abc");
  });

  it("migrates only sub-keys that have data", () => {
    const store = makeStore();

    // Only put data in shell outputs, leave others empty
    store.getState().appendShellOutput("sess-3", "output");

    store.getState().registerSessionEnvironment("sess-3", "env-3");

    const state = store.getState();
    expect(state.shell.outputs["env-3"]).toBe("output");
    expect(state.shell.outputs["sess-3"]).toBeUndefined();
    // Other stores should have no data for either key
    expect(state.gitStatus.byEnvironmentId["env-3"]).toBeUndefined();
    expect(state.gitStatus.byEnvironmentId["sess-3"]).toBeUndefined();
  });

  it("migrates workspace restoration feedback with the environment mapping", () => {
    const store = makeStore();
    const attempt = store.getState().beginWorkspaceRestoration("task-3", "sess-3", "sess-3");
    expect(attempt).not.toBeNull();

    store.getState().registerSessionEnvironment("sess-3", "env-3");

    const state = store.getState();
    expect(state.workspaceRestoration.byEnvironmentId["env-3"]).toMatchObject({
      taskId: "task-3",
      sessionId: "sess-3",
      environmentId: "env-3",
      status: "pending",
    });
    expect(state.workspaceRestoration.byEnvironmentId["env-3"]?.attemptId).toBe(attempt?.attemptId);
    expect(state.workspaceRestoration.byEnvironmentId["sess-3"]).toBeUndefined();

    expect(store.getState().completeWorkspaceRestoration(attempt!)).toBe(true);
    expect(store.getState().workspaceRestoration.byEnvironmentId["env-3"]).toMatchObject({
      status: "ready",
    });
    const newerAttempt = store.getState().beginWorkspaceRestoration("task-3", "sess-3", "env-3");
    expect(newerAttempt).toMatchObject({
      taskId: "task-3",
      sessionId: "sess-3",
      environmentId: "env-3",
      revision: 2,
      status: "pending",
    });
    expect(store.getState().failWorkspaceRestoration(attempt!, "stale result")).toBe(false);
    expect(store.getState().workspaceRestoration.byEnvironmentId["env-3"]).toMatchObject({
      revision: 2,
      status: "pending",
    });
  });

  it("settles and clears a migrated failure with its original attempt token", () => {
    const store = makeStore();
    const attempt = store.getState().beginWorkspaceRestoration("task-4", "sess-4", "sess-4");
    expect(attempt).not.toBeNull();

    store.getState().registerSessionEnvironment("sess-4", "env-4");

    expect(store.getState().failWorkspaceRestoration(attempt!, "restore failed")).toBe(true);
    expect(store.getState().workspaceRestoration.byEnvironmentId["env-4"]).toMatchObject({
      status: "error",
      details: "restore failed",
    });
    expect(store.getState().clearWorkspaceRestoration(attempt!)).toBe(true);
    expect(store.getState().workspaceRestoration.byEnvironmentId["env-4"]).toBeUndefined();
  });
});

describe("setGitStatus", () => {
  it("updates cached status when only branch diff totals change", () => {
    const store = makeStore();

    store.getState().setGitStatus("sess-1", {
      branch: "feature",
      remote_branch: "",
      ahead: 0,
      behind: 0,
      files: {},
      timestamp: "same-timestamp",
      branch_additions: 0,
      branch_deletions: 0,
    } as never);

    store.getState().setGitStatus("sess-1", {
      branch: "feature",
      remote_branch: "",
      ahead: 0,
      behind: 0,
      files: {},
      timestamp: "same-timestamp",
      branch_additions: 3,
      branch_deletions: 1,
    } as never);

    expect(store.getState().gitStatus.byEnvironmentId["sess-1"]).toMatchObject({
      branch_additions: 3,
      branch_deletions: 1,
    });
  });
});

describe("setTaskSession — cross-slice migration", () => {
  it("migrates env-keyed data when task_environment_id is set", () => {
    const store = makeCombinedStore();

    // Data arrives under fallback sessionId key before the mapping is known
    store.getState().setGitStatus("sess-1", { branch: "main" } as never);
    store.getState().appendShellOutput("sess-1", "abc");

    // Session update arrives with task_environment_id
    store.getState().setTaskSession({
      id: toSessionId("sess-1"),
      task_id: toTaskId("task-1"),
      state: "RUNNING",
      task_environment_id: "env-1",
      started_at: "",
      updated_at: "",
    });

    const state = store.getState();
    expect(state.environmentIdBySessionId["sess-1"]).toBe("env-1");
    expect(state.gitStatus.byEnvironmentId["env-1"]).toEqual({ branch: "main", files: {} });
    expect(state.gitStatus.byEnvironmentId["sess-1"]).toBeUndefined();
    expect(state.shell.outputs["env-1"]).toBe("abc");
    expect(state.shell.outputs["sess-1"]).toBeUndefined();
  });

  it("does not migrate when task_environment_id is absent", () => {
    const store = makeCombinedStore();

    store.getState().setGitStatus("sess-2", { branch: "dev" } as never);

    store.getState().setTaskSession({
      id: toSessionId("sess-2"),
      task_id: toTaskId("task-2"),
      state: "RUNNING",
      started_at: "",
      updated_at: "",
    });

    const state = store.getState();
    expect(state.environmentIdBySessionId["sess-2"]).toBeUndefined();
    expect(state.gitStatus.byEnvironmentId["sess-2"]).toEqual({ branch: "dev", files: {} });
  });
});

describe("setTaskSessionsForTask — bulk cross-slice migration", () => {
  it("migrates env-keyed data for all sessions with task_environment_id", () => {
    const store = makeCombinedStore();

    // Data under fallback keys
    store.getState().setGitStatus("sess-a", { branch: "a" } as never);
    store.getState().appendShellOutput("sess-b", "hello");

    store.getState().setTaskSessionsForTask(
      "task-1",
      [
        {
          id: toSessionId("sess-a"),
          task_id: toTaskId("task-1"),
          state: "COMPLETED",
          task_environment_id: "env-x",
          started_at: "",
          updated_at: "",
        },
        {
          id: toSessionId("sess-b"),
          task_id: toTaskId("task-1"),
          state: "RUNNING",
          task_environment_id: "env-y",
          started_at: "",
          updated_at: "",
        },
      ],
      {},
    );

    const state = store.getState();
    expect(state.gitStatus.byEnvironmentId["env-x"]).toEqual({ branch: "a", files: {} });
    expect(state.gitStatus.byEnvironmentId["sess-a"]).toBeUndefined();
    expect(state.shell.outputs["env-y"]).toBe("hello");
    expect(state.shell.outputs["sess-b"]).toBeUndefined();
  });
});
