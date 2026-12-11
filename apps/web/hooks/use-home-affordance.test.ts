import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useHomeAffordance } from "./use-home-affordance";

const state = {
  workspaces: { activeId: "ws-1" as string | null },
  userSettings: { startupPage: "task_overview" },
};

let inOffice = false;
let modeUnknown = false;

vi.mock("@/components/state-provider", () => ({
  useAppStore: (selector: (s: typeof state) => unknown) => selector(state),
}));

vi.mock("@/hooks/use-in-office", () => ({
  useInOffice: () => inOffice,
  useOfficeModeState: () => {
    if (modeUnknown) return "unknown";
    return inOffice ? "office" : "kanban";
  },
}));

describe("useHomeAffordance", () => {
  beforeEach(() => {
    state.workspaces.activeId = "ws-1";
    inOffice = false;
    modeUnknown = false;
    state.userSettings.startupPage = "task_overview";
  });

  it("defaults to a phone-only crumb pointing at the workspace overview", () => {
    const { result } = renderHook(() => useHomeAffordance());

    expect(result.current.mode).toBe("phone");
    expect(result.current.href).toBe("/?home=overview&workspaceId=ws-1");
  });

  it("follows the saved Threads startup page", () => {
    state.userSettings.startupPage = "threads";
    const { result } = renderHook(() => useHomeAffordance());
    expect(result.current).toMatchObject({ mode: "phone", href: "/threads?workspace=ws-1" });
  });

  it("drops the workspace param when no workspace is active", () => {
    state.workspaces.activeId = null;

    const { result } = renderHook(() => useHomeAffordance());

    expect(result.current.href).toBe("/?home=overview");
  });

  it("lands on the office dashboard for an office workspace", () => {
    inOffice = true;

    const { result } = renderHook(() => useHomeAffordance());

    // Carries the workspace id so this is byte-identical to the brand link's
    // `workspaceHomeHref`. The two render side by side in the sidebar header,
    // and pointing at different URLs was the original "two homes" defect.
    expect(result.current.href).toBe("/office?workspaceId=ws-1");
  });

  it("hides Home until workspace mode resolves", () => {
    modeUnknown = true;

    const { result } = renderHook(() => useHomeAffordance());

    expect(result.current.mode).toBe("none");
    expect(result.current.href).toBe("");
  });
});
