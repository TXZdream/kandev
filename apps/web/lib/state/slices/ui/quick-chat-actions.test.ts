import { beforeEach, describe, expect, it } from "vitest";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import {
  getChatDraftAttachments,
  getChatDraftText,
  setChatDraftAttachments,
  setChatDraftText,
} from "@/lib/local-storage";
import { createUISlice } from "./ui-slice";
import { getQuickChatSetupSessionId } from "./quick-chat-session";
import type { UISlice } from "./types";

const WORKSPACE_A = "workspace-a";
const WORKSPACE_B = "workspace-b";
const SESSION_A = "session-a";
const SESSION_B = "session-b";
const TEXT_MIME_TYPE = "text/plain";
const OPENING_ATTACHMENT_ID = "attachment-1";
const OPENING_ATTACHMENT_NAME = "trace.txt";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

function makeStore() {
  return create<UISlice>()(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    immer((...args) => ({ ...(createUISlice as any)(...args) })),
  );
}

// eslint-disable-next-line max-lines-per-function -- related quick-chat session state transitions share a store fixture.
describe("typed quick chat sessions", () => {
  it("registers a shared session without opening the Quick Chat dialog", () => {
    const store = makeStore();

    store.getState().addQuickChatSession(SESSION_A, WORKSPACE_A, "agent-a", "config");
    store.getState().setQuickChatInitialPrompt(SESSION_A, "Configure my workflow");

    expect(store.getState().quickChat).toMatchObject({
      isOpen: false,
      activeSessionId: SESSION_A,
      sessions: [
        {
          sessionId: SESSION_A,
          workspaceId: WORKSPACE_A,
          kind: "config",
          initialPrompt: "Configure my workflow",
        },
      ],
    });
  });

  it("seeds the complete opening payload into the session draft before rendering", () => {
    const store = makeStore();
    const openingPayload = {
      message: "Review this trace",
      clientMessageId: "opening-message-1",
      attachments: [
        {
          type: "resource" as const,
          attachment_id: OPENING_ATTACHMENT_ID,
          mime_type: TEXT_MIME_TYPE,
          name: OPENING_ATTACHMENT_NAME,
          size_bytes: 42,
          delivery_mode: "path" as const,
        },
      ],
    };
    store.getState().addQuickChatSession(SESSION_A, WORKSPACE_A, "agent-a", "config");

    store.getState().setQuickChatInitialPrompt(SESSION_A, openingPayload);

    expect(store.getState().quickChat.sessions[0].initialPrompt).toEqual(openingPayload);
    expect(getChatDraftText(SESSION_A)).toBe(openingPayload.message);
    expect(getChatDraftAttachments(SESSION_A)).toEqual([
      expect.objectContaining({
        attachmentId: OPENING_ATTACHMENT_ID,
        fileName: OPENING_ATTACHMENT_NAME,
        mimeType: TEXT_MIME_TYPE,
        size: 42,
        deliveryMode: "path",
      }),
    ]);
  });

  it("does not replace a manual draft while registering an opening payload", () => {
    const store = makeStore();
    store.getState().addQuickChatSession(SESSION_A, WORKSPACE_A, "agent-a", "config");
    setChatDraftText(SESSION_A, "manual follow-up");
    setChatDraftAttachments(SESSION_A, [
      {
        id: "follow-up-id",
        attachmentId: "follow-up-attachment",
        mimeType: TEXT_MIME_TYPE,
        fileName: "follow-up.txt",
        size: 18,
        isImage: false,
        deliveryMode: "path",
      },
    ]);

    store.getState().setQuickChatInitialPrompt(SESSION_A, {
      message: "Review this trace",
      attachments: [
        {
          type: "resource",
          attachment_id: "opening-attachment",
          mime_type: TEXT_MIME_TYPE,
          name: OPENING_ATTACHMENT_NAME,
          size_bytes: 42,
          delivery_mode: "path",
        },
      ],
    });

    expect(getChatDraftText(SESSION_A)).toBe("manual follow-up");
    expect(getChatDraftAttachments(SESSION_A)).toEqual([
      expect.objectContaining({ attachmentId: "follow-up-attachment" }),
    ]);
  });

  it("preserves task ownership when reopening or refreshing an existing session", () => {
    const store = makeStore();
    store.getState().addQuickChatSession(SESSION_A, WORKSPACE_A, "agent-a", "chat", "task-a");
    store.getState().closeQuickChat();

    store.getState().openQuickChat(SESSION_A, WORKSPACE_A);
    store.getState().addQuickChatSession(SESSION_A, WORKSPACE_A);

    expect(store.getState().quickChat.sessionOwnership[SESSION_A]).toEqual({
      workspaceId: WORKSPACE_A,
      taskId: "task-a",
    });
  });

  it("clears every workspace's unseen markers when the dialog opens", () => {
    const store = makeStore();
    store.getState().markQuickChatUnseenIdle("session-a", WORKSPACE_A);
    store.getState().markQuickChatUnseenIdle("session-b", WORKSPACE_B);

    store.getState().openQuickChat(SESSION_A, WORKSPACE_A);

    expect(store.getState().quickChat.unseenIdleByWorkspace).toEqual({});
  });

  it("prunes the workspace marker bucket when the active session is selected", () => {
    const store = makeStore();
    store.getState().addQuickChatSession(SESSION_A, WORKSPACE_A);
    store.getState().markQuickChatUnseenIdle(SESSION_A, WORKSPACE_A);

    store.getState().setActiveQuickChatSession(SESSION_A, WORKSPACE_A);

    expect(store.getState().quickChat.unseenIdleByWorkspace).toEqual({});
  });

  it("keeps unseen markers when opening a session owned by another workspace fails", () => {
    const store = makeStore();
    store.getState().addQuickChatSession(SESSION_A, WORKSPACE_A);
    store.getState().markQuickChatUnseenIdle(SESSION_A, WORKSPACE_A);

    store.getState().openQuickChat(SESSION_A, WORKSPACE_B);

    expect(store.getState().quickChat.isOpen).toBe(false);
    expect(store.getState().quickChat.unseenIdleByWorkspace).toEqual({
      [WORKSPACE_A]: { [SESSION_A]: true },
    });
  });

  it("opens a configuration setup tab in the unified quick chat store", () => {
    const store = makeStore();
    const setupId = getQuickChatSetupSessionId(WORKSPACE_A, "config");

    store.getState().openQuickChat("", WORKSPACE_A, undefined, "config");

    expect(store.getState().quickChat).toMatchObject({
      isOpen: true,
      activeSessionId: setupId,
      sessions: [{ sessionId: setupId, workspaceId: WORKSPACE_A, kind: "config" }],
    });
  });

  it("keeps ordinary and configuration sessions together without cross-workspace activation", () => {
    const store = makeStore();

    store.getState().openQuickChat("chat-a", WORKSPACE_A, "agent-a", "chat");
    store.getState().openQuickChat("config-a", WORKSPACE_A, "agent-config", "config");
    store.getState().openQuickChat("chat-b", WORKSPACE_B, "agent-b", "chat");
    store.getState().setActiveQuickChatSession("config-a", WORKSPACE_B);

    expect(store.getState().quickChat.sessions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sessionId: "chat-a", kind: "chat" }),
        expect.objectContaining({ sessionId: "config-a", kind: "config" }),
      ]),
    );
    expect(store.getState().quickChat.activeSessionId).toBe("chat-b");
  });

  it("keeps setup tabs distinct by workspace and kind", () => {
    const store = makeStore();

    store.getState().openQuickChat("", WORKSPACE_A, undefined, "config");
    store.getState().openQuickChat("", WORKSPACE_A, undefined, "chat");
    store.getState().openQuickChat("", WORKSPACE_B, undefined, "config");

    const setupTabs = store.getState().quickChat.sessions;
    expect(setupTabs).toHaveLength(3);
    expect(new Set(setupTabs.map((session) => session.sessionId)).size).toBe(3);
    expect(setupTabs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ workspaceId: WORKSPACE_A, kind: "config" }),
        expect.objectContaining({ workspaceId: WORKSPACE_A, kind: "chat" }),
        expect.objectContaining({ workspaceId: WORKSPACE_B, kind: "config" }),
      ]),
    );
  });

  it("does not open the modal for an existing session from another workspace", () => {
    const store = makeStore();
    store.getState().openQuickChat(SESSION_A, WORKSPACE_A, undefined, "chat");
    store.getState().closeQuickChat();

    store.getState().openQuickChat(SESSION_A, WORKSPACE_B, undefined, "chat");

    expect(store.getState().quickChat.isOpen).toBe(false);
    expect(store.getState().quickChat.activeSessionId).toBe(SESSION_A);
  });

  it("does not activate a registered session from another workspace while quick chat is open", () => {
    const store = makeStore();
    store.getState().openQuickChat(SESSION_B, WORKSPACE_B, undefined, "chat");

    store.getState().addQuickChatSession(SESSION_A, WORKSPACE_A, "agent-a", "config");

    expect(store.getState().quickChat).toMatchObject({
      isOpen: true,
      activeSessionId: SESSION_B,
      sessions: expect.arrayContaining([
        expect.objectContaining({ sessionId: SESSION_A, workspaceId: WORKSPACE_A }),
        expect.objectContaining({ sessionId: SESSION_B, workspaceId: WORKSPACE_B }),
      ]),
    });
  });

  it("does not activate another workspace after the last local tab closes", () => {
    const store = makeStore();
    store.getState().openQuickChat(SESSION_B, WORKSPACE_B, undefined, "chat");
    store.getState().openQuickChat(SESSION_A, WORKSPACE_A, undefined, "config");

    store.getState().closeQuickChatSession(SESSION_A);

    expect(store.getState().quickChat).toMatchObject({
      isOpen: false,
      activeSessionId: null,
      sessions: [expect.objectContaining({ sessionId: SESSION_B })],
    });
  });
});

describe("configuration quick chat uniqueness", () => {
  it("opens the existing configuration session instead of creating another setup", () => {
    const store = makeStore();
    store.getState().addQuickChatSession(SESSION_A, WORKSPACE_A, "agent-a", "config");

    store.getState().openQuickChat("", WORKSPACE_A, undefined, "config");

    expect(store.getState().quickChat).toMatchObject({
      isOpen: true,
      activeSessionId: SESSION_A,
      sessions: [expect.objectContaining({ sessionId: SESSION_A, kind: "config" })],
    });
  });
});

describe("late quick chat creation after deletion", () => {
  it.each(["openQuickChat", "addQuickChatSession"] as const)(
    "%s respects deletion tombstones",
    (action) => {
      const store = makeStore();
      store.getState().openQuickChat(SESSION_A, WORKSPACE_A, "agent-a", "chat", "task-a");
      store.getState().removeQuickChatSessionsForTask("task-a");
      store.getState().openQuickChat(SESSION_B, WORKSPACE_A, "agent-b", "chat", "task-b");
      store.getState()[action](SESSION_A, WORKSPACE_A, "agent-a", "chat", "task-a");
      expect(store.getState().quickChat.sessions.map((session) => session.sessionId)).toEqual([
        SESSION_B,
      ]);
      expect(store.getState().quickChat.activeSessionId).toBe(SESSION_B);
    },
  );
});

describe("rejected late responses preserve pending opens", () => {
  it.each(["openQuickChat", "addQuickChatSession"] as const)(
    "%s preserves the pending selection",
    (action) => {
      const store = makeStore();
      store.getState().openQuickChat(SESSION_A, WORKSPACE_A, "agent-a", "chat", "task-a");
      store.getState().removeQuickChatSessionsForTask("task-a");
      const pendingOpen = { workspaceId: WORKSPACE_B, kind: "chat" as const, selectionRevision: 3 };
      store.setState((state) => ({ quickChat: { ...state.quickChat, pendingOpen } }));
      store.getState()[action](SESSION_A, WORKSPACE_A, "agent-a", "chat", "task-a");
      expect(store.getState().quickChat.pendingOpen).toEqual(pendingOpen);
    },
  );
});
