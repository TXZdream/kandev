import { beforeEach, describe, it, expect, vi } from "vitest";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import { createSessionSlice } from "./session-slice";
import type { SessionSlice } from "./types";
import type { TaskWalkthrough, WalkthroughStep } from "@/lib/types/http";

const mockGetPlanLastSeen = vi.fn();
const mockSetPlanLastSeen = vi.fn();
const mockGetWalkthroughLastSeen = vi.fn();
const mockSetWalkthroughLastSeen = vi.fn();

vi.mock("@/lib/local-storage", () => ({
  getPlanLastSeen: (...args: unknown[]) => mockGetPlanLastSeen(...args),
  setPlanLastSeen: (...args: unknown[]) => mockSetPlanLastSeen(...args),
}));

vi.mock("@/lib/walkthrough-notification-storage", () => ({
  getWalkthroughLastSeen: (...args: unknown[]) => mockGetWalkthroughLastSeen(...args),
  setWalkthroughLastSeen: (...args: unknown[]) => mockSetWalkthroughLastSeen(...args),
}));

function makeStore() {
  return create<SessionSlice>()(immer(createSessionSlice));
}

const TASK_ID = "task-1";
const TS_EPOCH = "2026-04-20T00:00:00Z";
const TS_LATER = "2026-04-20T01:00:00Z";

function steps(n: number): WalkthroughStep[] {
  return Array.from({ length: n }, (_, i) => ({
    file: `f${i}.go`,
    line: i + 1,
    text: `step ${i}`,
  }));
}

function makeWalkthrough(overrides: Partial<TaskWalkthrough> = {}): TaskWalkthrough {
  return {
    id: "wt-1",
    task_id: TASK_ID,
    title: "Walkthrough",
    steps: steps(3),
    created_by: "agent",
    created_at: TS_EPOCH,
    updated_at: TS_EPOCH,
    ...overrides,
  };
}

describe("walkthrough slice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPlanLastSeen.mockReturnValue(null);
    mockGetWalkthroughLastSeen.mockReturnValue(null);
  });

  it("setWalkthrough stores the tour", () => {
    const store = makeStore();
    store.getState().setWalkthrough(TASK_ID, makeWalkthrough());

    expect(store.getState().walkthroughs.byTaskId[TASK_ID]?.steps).toHaveLength(3);
  });

  it("markWalkthroughSeen records the current updated_at", () => {
    const store = makeStore();
    store.getState().setWalkthrough(TASK_ID, makeWalkthrough({ updated_at: TS_LATER }));

    store.getState().markWalkthroughSeen(TASK_ID);

    expect(store.getState().walkthroughs.lastSeenUpdatedAtByTaskId[TASK_ID]).toBe(TS_LATER);
    expect(mockSetWalkthroughLastSeen).toHaveBeenCalledWith(TASK_ID, TS_LATER);
  });

  it("setWalkthrough hydrates stored lastSeenUpdatedAtByTaskId", () => {
    mockGetWalkthroughLastSeen.mockReturnValue(TS_LATER);
    const store = makeStore();

    store.getState().setWalkthrough(TASK_ID, makeWalkthrough({ updated_at: TS_LATER }));

    expect(store.getState().walkthroughs.lastSeenUpdatedAtByTaskId[TASK_ID]).toBe(TS_LATER);
  });

  it("setWalkthrough does not advance lastSeenUpdatedAtByTaskId on update", () => {
    const store = makeStore();
    store.getState().setWalkthrough(TASK_ID, makeWalkthrough({ updated_at: TS_EPOCH }));
    store.getState().markWalkthroughSeen(TASK_ID);

    store.getState().setWalkthrough(TASK_ID, makeWalkthrough({ updated_at: TS_LATER }));

    expect(store.getState().walkthroughs.lastSeenUpdatedAtByTaskId[TASK_ID]).toBe(TS_EPOCH);
  });
});
