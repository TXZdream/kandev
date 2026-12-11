import { describe, expect, it } from "vitest";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { mergeChangeHistory } from "./change-history";

const change = (id: string, at: string) => ({ id, created_at: at }) as WorkspaceChange;
const hold = (id: string, created: string, resolved?: string) =>
  ({ id, created_at: created, resolved_at: resolved }) as AssistantHold;

describe("mergeChangeHistory", () => {
  it("orders changes and confirmed actions newest first by when they took effect", () => {
    const entries = mergeChangeHistory(
      [change("c-old", "2026-12-10T08:00:00Z"), change("c-new", "2026-12-10T12:00:00Z")],
      [hold("h", "2026-12-10T07:00:00Z", "2026-12-10T10:00:00Z")],
    );
    expect(entries.map((entry) => entry.key)).toEqual(["change:c-new", "hold:h", "change:c-old"]);
    expect(entries[1].at).toBe("2026-12-10T10:00:00Z");
  });

  it("falls back to the hold time when the resolution time is missing", () => {
    expect(mergeChangeHistory([], [hold("h", "2026-12-10T07:00:00Z")])[0].at).toBe(
      "2026-12-10T07:00:00Z",
    );
  });
});
