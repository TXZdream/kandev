import { describe, expect, it } from "vitest";
import { getQuickChatSetupSessionId } from "./quick-chat-session";
import {
  orderQuickChatTabs,
  resolveQuickChatTabOrder,
  type QuickChatTabDescriptor,
} from "./quick-chat-tab-order";

const OLD_CHAT_REFERENCE = "conversation:old";
const NEW_CHAT_REFERENCE = "conversation:new";
const OTHER_CHAT_REFERENCE = "conversation:other";

describe("resolveQuickChatTabOrder", () => {
  it("keeps known saved tabs once and appends new tabs in baseline order", () => {
    const baseline: QuickChatTabDescriptor[] = [
      { reference: OLD_CHAT_REFERENCE, baselineOrder: 0 },
      { reference: OTHER_CHAT_REFERENCE, baselineOrder: 1 },
      { reference: NEW_CHAT_REFERENCE, baselineOrder: 2 },
    ];

    expect(
      resolveQuickChatTabOrder(baseline, [
        OTHER_CHAT_REFERENCE,
        OTHER_CHAT_REFERENCE,
        "conversation:missing",
        OLD_CHAT_REFERENCE,
      ]),
    ).toEqual([OTHER_CHAT_REFERENCE, OLD_CHAT_REFERENCE, NEW_CHAT_REFERENCE]);
  });
});

describe("orderQuickChatTabs", () => {
  it("orders tabs from saved references, ignores retired terminal references, and keeps setup tabs trailing", () => {
    const sessions = [
      { sessionId: "old", workspaceId: "ws", kind: "chat" as const },
      { sessionId: "new", workspaceId: "ws", kind: "chat" as const },
      {
        sessionId: getQuickChatSetupSessionId("ws", "chat"),
        workspaceId: "ws",
        kind: "chat" as const,
      },
    ];

    const result = orderQuickChatTabs(sessions, [
      "terminal:terminal-1",
      NEW_CHAT_REFERENCE,
      OLD_CHAT_REFERENCE,
      "conversation:unknown",
    ]);

    expect(result.order).toEqual([NEW_CHAT_REFERENCE, OLD_CHAT_REFERENCE]);
    expect(result.sessions.map((session) => session.sessionId)).toEqual([
      "new",
      "old",
      getQuickChatSetupSessionId("ws", "chat"),
    ]);
  });
});
