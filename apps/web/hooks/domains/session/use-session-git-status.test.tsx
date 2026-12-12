import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppState } from "@/lib/state/store";
import { useSessionGitStatus } from "./use-session-git-status";

const mocks = vi.hoisted(() => ({
  state: {} as AppState,
  unsubscribeSession: vi.fn(),
  subscribeSession: vi.fn(() => mocks.unsubscribeSession),
  client: null as { subscribeSession: (sessionId: string) => () => void } | null,
}));
const FIRST_SESSION_ID = "session-1";
const FIRST_ENVIRONMENT_ID = "environment-1";

vi.mock("@/components/state-provider", () => ({
  useAppStore: (selector: (state: AppState) => unknown) => selector(mocks.state),
}));
vi.mock("@/lib/ws/connection", () => ({
  getWebSocketClient: () => mocks.client,
  useWebSocketClient: () => mocks.client,
}));

describe("useSessionGitStatus", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("subscribes only while the session detail is active", () => {
    mocks.client = { subscribeSession: mocks.subscribeSession };
    mocks.state.environmentIdBySessionId = { [FIRST_SESSION_ID]: FIRST_ENVIRONMENT_ID };
    mocks.state.gitStatus = { byEnvironmentId: {} } as AppState["gitStatus"];
    mocks.state.connection = { status: "connected" } as AppState["connection"];

    const hook = renderHook(
      ({ detailActive }) => useSessionGitStatus(FIRST_SESSION_ID, { detailActive }),
      {
        initialProps: { detailActive: false },
      },
    );

    expect(mocks.subscribeSession).not.toHaveBeenCalled();

    hook.rerender({ detailActive: true });
    expect(mocks.subscribeSession).toHaveBeenCalledOnce();
    expect(mocks.subscribeSession).toHaveBeenCalledWith(FIRST_SESSION_ID);

    hook.rerender({ detailActive: false });
    expect(mocks.subscribeSession).toHaveBeenCalledOnce();
    expect(mocks.unsubscribeSession).toHaveBeenCalledOnce();
  });
});

describe("useSessionGitStatus subscription readiness", () => {
  afterEach(cleanup);

  it("subscribes when the client registers after the connected state", () => {
    mocks.client = null;
    mocks.state.environmentIdBySessionId = {};
    mocks.state.gitStatus = { byEnvironmentId: {} } as AppState["gitStatus"];
    mocks.state.connection = { status: "connected" } as AppState["connection"];
    mocks.subscribeSession.mockClear();
    const hook = renderHook(() => useSessionGitStatus("session-1"));
    expect(mocks.subscribeSession).not.toHaveBeenCalled();

    mocks.client = { subscribeSession: mocks.subscribeSession };
    hook.rerender();

    expect(mocks.subscribeSession).toHaveBeenCalledOnce();
    expect(mocks.subscribeSession).toHaveBeenCalledWith("session-1");
  });
});
