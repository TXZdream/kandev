import { it, expect } from "vitest";
import { createUpdateTracker, observeTaskUpdate, acknowledgeUpdate } from "./task-update-state";

it("seeds silently, latches reversals and ignores stale acknowledgements", () => {
  const base = observeTaskUpdate(undefined, {
    step: "one",
    state: "OPEN",
    revision: 1,
    outcome: "idle",
  });
  expect(base.pending).toBe(false);
  const running = observeTaskUpdate(base, { revision: 2, outcome: "working" });
  expect(running.pending).toBe(true);
  const idle = observeTaskUpdate(running, { revision: 3, outcome: "idle" });
  expect(acknowledgeUpdate(idle, running.generation)).toBe(idle);
  const seen = acknowledgeUpdate(idle, idle.generation);
  expect(seen.pending).toBe(false);
  expect(observeTaskUpdate(seen, { revision: 2, outcome: "working" })).toBe(seen);
  expect(observeTaskUpdate(seen, { revision: 4, outcome: "idle" }).pending).toBe(false);
  expect(observeTaskUpdate(seen, { step: "two" }).pending).toBe(true);
});

it("restores unseen transitions in the same scope and persists acknowledgements", async () => {
  const key = "task-updates:scope-test";
  localStorage.removeItem(key);
  try {
    const first = createUpdateTracker(key);
    first.observe("id", { state: "OPEN", updated: 10 });
    first.observe("id", { state: "REVIEW", updated: 11 });
    await Promise.resolve();
    const restored = createUpdateTracker(key);
    expect(restored.pending("id")).toBe(1);
    expect(createUpdateTracker(null).pending("id")).toBe(0);
    restored.read("id", 1);
    restored.observe("id", { state: "OPEN", updated: 10 });
    await Promise.resolve();
    expect(createUpdateTracker(key).pending("id")).toBe(0);
  } finally {
    localStorage.removeItem(key);
  }
});
