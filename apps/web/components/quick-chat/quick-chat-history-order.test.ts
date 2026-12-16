import { describe, expect, it } from "vitest";
import type { QuickChatSession } from "@/lib/state/slices/ui/types";
import { nextConversationAfterDelete, sortQuickChatHistory } from "./quick-chat-history-order";

const WORKSPACE_ID = "ws-1";

function session(id: string, kind: "chat" | "config" = "chat"): QuickChatSession {
  return { sessionId: id, workspaceId: WORKSPACE_ID, kind, name: id };
}

// @covers AC-TASKS-COMMAND-CENTER-002.11
describe("sortQuickChatHistory", () => {
  it("separates setup drafts and orders persisted chats by most recent activity descending", () => {
    const setup = session("quick-chat-setup:ws-1:chat");
    const older = session("chat-old");
    const newerUpdated = session("chat-updated");
    const newestSettled = session("chat-settled");

    const result = sortQuickChatHistory(
      [older, setup, newerUpdated, newestSettled],
      {
        "chat-old": { started_at: "2026-12-16T08:00:00Z", updated_at: "2026-12-16T09:00:00Z" },
        "chat-updated": { started_at: "2026-12-16T07:00:00Z", updated_at: "2026-12-16T11:00:00Z" },
        "chat-settled": { started_at: "2026-12-16T06:00:00Z", updated_at: "2026-12-16T10:00:00Z" },
      },
      {
        "chat-settled": "2026-12-16T12:00:00Z",
      },
    );

    expect(result.setupSessions.map((s) => s.sessionId)).toEqual(["quick-chat-setup:ws-1:chat"]);
    expect(result.persistedSessions.map((s) => s.sessionId)).toEqual([
      "chat-settled",
      "chat-updated",
      "chat-old",
    ]);
  });

  it("falls back to started_at and preserves newer insertion order when timestamps are missing", () => {
    const first = session("chat-1");
    const second = session("chat-2");
    const result = sortQuickChatHistory([first, second], {}, {});
    expect(result.persistedSessions.map((s) => s.sessionId)).toEqual(["chat-2", "chat-1"]);
  });
});

describe("nextConversationAfterDelete", () => {
  it("selects the next row when deleting a middle or top item, or previous when deleting last", () => {
    const ordered = [session("a"), session("b"), session("c")];
    expect(nextConversationAfterDelete(ordered, "a")).toBe("b");
    expect(nextConversationAfterDelete(ordered, "b")).toBe("c");
    expect(nextConversationAfterDelete(ordered, "c")).toBe("b");
    expect(nextConversationAfterDelete([session("a")], "a")).toBeNull();
  });
});
