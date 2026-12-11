import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ListQuickChatSessionsResponse } from "@/lib/api/domains/workspace-api";
import type { TaskSession } from "@/lib/types/http";
const apiMock = vi.hoisted(() => ({
  listQuickChatSessions: vi.fn(),
}));

const syncMock = vi.hoisted(() => ({
  migrateStoredQuickChatNames: vi.fn(),
  toQuickChatSessions: vi.fn((sessions: unknown[]) => sessions),
}));

const storeApiMock = vi.hoisted(() => ({
  getState: () => mockState,
}));

type MockState = {
  connection: { status: string };
  quickChat: {
    syncRevisionByWorkspace: Record<string, number>;
    configChatRestarts: Record<string, { sessionId: string; source: string; status: string }>;
  };
  taskSessions: { items: Record<string, TaskSession> };
  setTaskSession: (session: TaskSession) => void;
  syncQuickChatSessions: (...args: unknown[]) => void;
  syncConfigChatRestart: (...args: unknown[]) => void;
  setConfigChatRestart: (...args: unknown[]) => void;
};

let mockState: MockState;

vi.mock("@/components/state-provider", () => ({
  useAppStore: (selector: (state: MockState) => unknown) => selector(mockState),
  useAppStoreApi: () => storeApiMock,
}));
vi.mock("@/lib/api/domains/workspace-api", () => ({
  listQuickChatSessions: apiMock.listQuickChatSessions,
}));
vi.mock("@/lib/local-storage", () => ({ getStoredQuickChatNames: vi.fn(() => ({})) }));
vi.mock("@/lib/quick-chat/map-sessions", () => ({
  toQuickChatSessions: syncMock.toQuickChatSessions,
}));
vi.mock("@/lib/quick-chat/rename", () => ({
  migrateStoredQuickChatNames: syncMock.migrateStoredQuickChatNames,
}));

import { useQuickChatResync } from "./use-quick-chat-resync";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((innerResolve) => {
    resolve = innerResolve;
  });
  return { promise, resolve };
}

function taskSession(state: TaskSession["state"], updatedAt: string): TaskSession {
  // The resync boundary only reads the stable identity, state, and update timestamp.
  return {
    id: "session-1",
    task_id: "task-1",
    state,
    updated_at: updatedAt,
  } as unknown as TaskSession;
}

const WORKSPACE_ID = "workspace-1";
const EMPTY_SESSIONS_RESPONSE = { sessions: [], task_sessions: [] };

// eslint-disable-next-line max-lines-per-function -- resync scenarios share one connection fixture.
describe("useQuickChatResync", () => {
  beforeEach(() => {
    mockState = {
      connection: { status: "connected" },
      quickChat: { syncRevisionByWorkspace: { [WORKSPACE_ID]: 0 }, configChatRestarts: {} },
      setTaskSession: vi.fn(),
      taskSessions: { items: {} },
      syncQuickChatSessions: vi.fn(),
      syncConfigChatRestart: vi.fn(),
      setConfigChatRestart: vi.fn(),
    };
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("projects an in-flight restart instead of treating an empty list as permission to create", async () => {
    apiMock.listQuickChatSessions.mockResolvedValue({
      sessions: [],
      task_sessions: [],
      config_chat_restart_pending: true,
      config_chat_retiring_session_id: "retiring-session",
    });
    renderHook(() => useQuickChatResync(WORKSPACE_ID));
    await waitFor(() =>
      expect(mockState.syncConfigChatRestart).toHaveBeenCalledWith(
        WORKSPACE_ID,
        true,
        "retiring-session",
      ),
    );
  });

  it("discards a superseded response and retries the latest workspace state", async () => {
    const firstSessions = deferred<ListQuickChatSessionsResponse>();
    const latestSessions = deferred<ListQuickChatSessionsResponse>();
    apiMock.listQuickChatSessions
      .mockReturnValueOnce(firstSessions.promise)
      .mockReturnValueOnce(latestSessions.promise);

    renderHook(() => useQuickChatResync(WORKSPACE_ID));

    await act(async () => {
      mockState.quickChat.syncRevisionByWorkspace[WORKSPACE_ID] = 1;
      firstSessions.resolve(EMPTY_SESSIONS_RESPONSE);
      await Promise.resolve();
    });

    await waitFor(() => expect(apiMock.listQuickChatSessions).toHaveBeenCalledTimes(2));

    await act(async () => {
      latestSessions.resolve(EMPTY_SESSIONS_RESPONSE);
      await Promise.resolve();
    });

    await waitFor(() => expect(mockState.syncQuickChatSessions).toHaveBeenCalledTimes(1));
  });

  it("accepts a snapshot when the workspace has no revision entry yet", async () => {
    mockState.quickChat.syncRevisionByWorkspace = {};
    apiMock.listQuickChatSessions.mockResolvedValueOnce(EMPTY_SESSIONS_RESPONSE);

    renderHook(() => useQuickChatResync(WORKSPACE_ID));

    await waitFor(() => expect(mockState.syncQuickChatSessions).toHaveBeenCalledTimes(1));

    expect(apiMock.listQuickChatSessions).toHaveBeenCalledTimes(1);
  });

  it("does not overwrite a newer live task session with a stale resync row", async () => {
    const stale = taskSession("RUNNING", "2099-01-01T00:00:00Z");
    mockState.taskSessions.items[stale.id] = taskSession("IDLE", "2099-01-01T00:01:00Z");
    apiMock.listQuickChatSessions.mockResolvedValueOnce({
      sessions: [],
      task_sessions: [stale],
    });

    renderHook(() => useQuickChatResync(WORKSPACE_ID));

    await waitFor(() => expect(mockState.syncQuickChatSessions).toHaveBeenCalledTimes(1));

    expect(mockState.setTaskSession).not.toHaveBeenCalled();
  });

  it("does not let an exact-second resync row regress a fractional-second live row", async () => {
    // "2099-01-01T00:00:00.1Z" is newer than "2099-01-01T00:00:00Z" even though a
    // lexicographic comparison sorts the exact-second string as larger.
    const stale = taskSession("RUNNING", "2099-01-01T00:00:00Z");
    mockState.taskSessions.items[stale.id] = taskSession("IDLE", "2099-01-01T00:00:00.1Z");
    apiMock.listQuickChatSessions.mockResolvedValueOnce({
      sessions: [],
      task_sessions: [stale],
    });

    renderHook(() => useQuickChatResync(WORKSPACE_ID));

    await waitFor(() => expect(mockState.syncQuickChatSessions).toHaveBeenCalledTimes(1));

    expect(mockState.setTaskSession).not.toHaveBeenCalled();
  });

  it("applies a fractional-second resync row newer than an exact-second live row", async () => {
    const fresh = taskSession("IDLE", "2099-01-01T00:00:00.1Z");
    mockState.taskSessions.items[fresh.id] = taskSession("RUNNING", "2099-01-01T00:00:00Z");
    apiMock.listQuickChatSessions.mockResolvedValueOnce({
      sessions: [],
      task_sessions: [fresh],
    });

    renderHook(() => useQuickChatResync(WORKSPACE_ID));

    await waitFor(() => expect(mockState.syncQuickChatSessions).toHaveBeenCalledTimes(1));

    expect(mockState.setTaskSession).toHaveBeenCalledWith(fresh);
  });

  it("stops retrying after the cap when every response observes a newer revision", async () => {
    // Every fetch captures revision R, then the store bumps to R+1 before the
    // response is compared, so each attempt is discarded as stale.
    apiMock.listQuickChatSessions.mockImplementation(() => {
      const response = Promise.resolve(EMPTY_SESSIONS_RESPONSE);
      queueMicrotask(() => {
        mockState.quickChat.syncRevisionByWorkspace[WORKSPACE_ID] += 1;
      });
      return response;
    });

    renderHook(() => useQuickChatResync(WORKSPACE_ID));

    await waitFor(() => expect(apiMock.listQuickChatSessions.mock.calls.length).toBe(4));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(apiMock.listQuickChatSessions.mock.calls.length).toBe(4);
    expect(mockState.syncQuickChatSessions).not.toHaveBeenCalled();
  });

  it("starts a fresh retry budget after reconnecting", async () => {
    let phase: "first" | "second" = "first";
    let requestsInPhase = 0;
    apiMock.listQuickChatSessions.mockImplementation(() => {
      requestsInPhase += 1;
      const response = Promise.resolve(EMPTY_SESSIONS_RESPONSE);
      if (phase === "first" || requestsInPhase === 1) {
        queueMicrotask(() => {
          mockState.quickChat.syncRevisionByWorkspace[WORKSPACE_ID] += 1;
        });
      }
      return response;
    });

    const rendered = renderHook(() => useQuickChatResync(WORKSPACE_ID));
    await waitFor(() => expect(apiMock.listQuickChatSessions).toHaveBeenCalledTimes(4));

    act(() => {
      mockState.connection.status = "disconnected";
      rendered.rerender();
    });
    phase = "second";
    requestsInPhase = 0;
    act(() => {
      mockState.connection.status = "connected";
      rendered.rerender();
    });

    await waitFor(() => expect(mockState.syncQuickChatSessions).toHaveBeenCalledTimes(1));
    expect(apiMock.listQuickChatSessions).toHaveBeenCalledTimes(6);
  });

  it("settles chat restart after the session list resyncs", async () => {
    apiMock.listQuickChatSessions.mockReset().mockResolvedValue({
      ...EMPTY_SESSIONS_RESPONSE,
      config_chat_restart_pending: false,
    });
    mockState.quickChat.configChatRestarts[WORKSPACE_ID] = {
      sessionId: "old",
      source: "server",
      status: "restarting",
    };
    renderHook(() => useQuickChatResync(WORKSPACE_ID));
    await waitFor(() =>
      expect(mockState.syncConfigChatRestart).toHaveBeenCalledWith(WORKSPACE_ID, false, undefined),
    );
    expect(mockState.setConfigChatRestart).not.toHaveBeenCalled();
  });

  it("makes a hanging restart status request recoverable after its deadline", async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((delay) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), delay);
      return controller.signal;
    });
    apiMock.listQuickChatSessions.mockReset().mockImplementation(
      (_workspace, options) =>
        new Promise((_resolve, reject) => {
          options?.init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("aborted", "AbortError")),
            { once: true },
          );
        }),
    );
    mockState.quickChat.configChatRestarts[WORKSPACE_ID] = {
      sessionId: "old",
      source: "server",
      status: "restarting",
    };
    renderHook(() => useQuickChatResync(WORKSPACE_ID));
    try {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(mockState.setConfigChatRestart).toHaveBeenCalledWith(WORKSPACE_ID, {
        sessionId: "old",
        source: "server",
        status: "uncertain",
      });
    } finally {
      cleanup();
      timeout.mockRestore();
      vi.useRealTimers();
    }
  });
});
