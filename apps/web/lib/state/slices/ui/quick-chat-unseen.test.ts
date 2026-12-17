import { describe, expect, it } from "vitest";
import { createAppStore } from "@/lib/state/store";
import { selectQuickChatHasUnseenIdle } from "./quick-chat-unseen-selectors";
type QuickChatWithUnseenMarkers = {
  unseenIdleByWorkspace: Record<string, Record<string, true>>;
};
const SESSION_ID = "session-1";
const WORKSPACE_ID = "workspace-1";
const OTHER_SESSION_ID = "session-2";

describe("quick chat unseen idle markers", () => {
  it("keeps markers until the transcript is visible", () => {
    const store = createAppStore();
    store.setState({
      quickChat: {
        ...store.getState().quickChat,
        unseenIdleByWorkspace: { [WORKSPACE_ID]: { [SESSION_ID]: true } },
      } as never,
    });

    store.getState().openQuickChat(SESSION_ID, WORKSPACE_ID);

    expect(
      (store.getState().quickChat as unknown as QuickChatWithUnseenMarkers).unseenIdleByWorkspace,
    ).toEqual({ [WORKSPACE_ID]: { [SESSION_ID]: true } });
  });
  it("only clears the foreground conversation", () => {
    const store = createAppStore();
    const state = store.getState();
    state.addQuickChatSession(SESSION_ID, WORKSPACE_ID);
    state.addQuickChatSession(OTHER_SESSION_ID, WORKSPACE_ID);
    state.markQuickChatUnseenIdle(SESSION_ID, WORKSPACE_ID);
    state.markQuickChatUnseenIdle(OTHER_SESSION_ID, WORKSPACE_ID);
    state.openQuickChat(SESSION_ID, WORKSPACE_ID);
    state.acknowledgeQuickChatResult(SESSION_ID, WORKSPACE_ID);
    expect(selectQuickChatHasUnseenIdle(store.getState(), WORKSPACE_ID)).toBe(true);
    expect(store.getState().quickChat.unseenIdleByWorkspace[WORKSPACE_ID]).toEqual({
      [OTHER_SESSION_ID]: true,
    });
  });
});
