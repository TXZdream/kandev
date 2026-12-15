import { describe, expect, it } from "vitest";
import type { Task } from "@/lib/types/http";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { ClarificationInboxBundle } from "@/lib/types/clarification-inbox";
import type { FailedInboxRow } from "@/lib/types/failed-inbox";
import type { PRAttentionTask } from "@/lib/types/pr-attention";
import { mergeNeedsYou, todayBadgeCount } from "./merge-needs-you";

const bundle = (id: string, at: string) =>
  ({ pending_id: id, created_at: at }) as ClarificationInboxBundle;
const hold = (id: string, at: string) => ({ id, created_at: at }) as AssistantHold;
const failed = (id: string, at?: string) =>
  ({ task_id: id, failure_instant: at }) as FailedInboxRow;
const pr = (id: string, observed: string[]) =>
  ({
    task_id: id,
    prs: [{ reasons: observed.map((observed_at) => ({ observed_at })) }],
  }) as unknown as PRAttentionTask;

describe("mergeNeedsYou", () => {
  it("orders every kind oldest first, unknown times last in source order", () => {
    const items = mergeNeedsYou({
      bundles: [bundle("q", "2026-12-10T10:00:00Z")],
      holds: [hold("h", "2026-12-10T08:00:00Z")],
      failedRows: [failed("f-unknown"), failed("f", "2026-12-10T09:00:00Z")],
      prTasks: [pr("p", ["2026-12-10T11:00:00Z", "2026-12-10T07:30:00Z"]), pr("p-none", [])],
    });
    expect(items.map((item) => item.key)).toEqual([
      "pr:p",
      "hold:h",
      "failed:f",
      "clarification:q",
      "failed:f-unknown",
      "pr:p-none",
    ]);
  });

  it("lists blocked and permission tasks once while respecting hidden clarification questions", () => {
    const tasks = [
      { id: "a", state: "BLOCKED" },
      { id: "b", task_pending_action: "permission" },
      { id: "c", state: "BLOCKED" },
      { id: "hidden", state: "WAITING_FOR_INPUT", task_pending_action: "clarification" },
    ] as Task[];
    const items = mergeNeedsYou({
      tasks,
      bundles: [],
      holds: [],
      failedRows: [],
      prTasks: [pr("c", [])],
    });
    expect(items.map((item) => item.key)).toEqual(["pr:c", "task:a", "task:b"]);
    expect(
      todayBadgeCount(1, { bundles: [], holds: [], failedRows: [], prTasks: [pr("c", [])] }, [
        "a",
        "b",
        "c",
      ]),
    ).toBe(items.length);
    expect(
      todayBadgeCount(
        4,
        {
          bundles: [],
          holds: [{ ...hold("h", ""), task_id: "a" }],
          failedRows: [failed("b")],
          prTasks: [pr("c", [])],
        },
        ["a", "b", "c"],
      ),
    ).toBe(6);
  });

  it("returns an empty list when nothing waits", () => {
    expect(mergeNeedsYou({ bundles: [], holds: [], failedRows: [], prTasks: [] })).toEqual([]);
  });
});
