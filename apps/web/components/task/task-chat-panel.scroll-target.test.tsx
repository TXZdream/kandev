/* eslint-disable max-lines -- related prompt-target lifecycle regressions share one focused harness. */
import { StrictMode, useLayoutEffect } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageListHandle } from "./chat/message-list-shared";
import type { LoadMessageWindowResult } from "@/hooks/domains/session/load-message-window";

const { mockAppStoreState, mockAppStoreApi } = vi.hoisted(() => {
  const appStoreState = {
    messages: { bySession: { "session-1": [{ id: "message-1" }] } },
    messagePrompts: { generationBySession: { "session-1": 0 } },
  };
  return {
    mockAppStoreState: appStoreState,
    mockAppStoreApi: {
      getState: () => ({
        messages: appStoreState.messages,
        messagePrompts: appStoreState.messagePrompts,
        mergeMessages: vi.fn(),
      }),
    },
  };
});

vi.mock("@/components/state-provider", () => ({
  useAppStore: vi.fn(),
  useAppStoreApi: () => mockAppStoreApi,
}));

vi.mock("@/hooks/domains/session/load-message-window", () => ({
  loadMessageWindowAround: vi.fn(),
}));

import {
  isMessageRowRendered,
  usePendingMessageScroll,
  usePendingScrollToStart,
  cancelOlderTranscriptNavigation,
  type PendingMessageScrollTarget,
} from "./task-chat-panel";
import type { RenderItem } from "@/hooks/use-processed-messages";
import { loadMessageWindowAround } from "@/hooks/domains/session/load-message-window";

describe("isMessageRowRendered", () => {
  it("only treats direct message items as scrollable rows", () => {
    const items = [
      {
        type: "turn_group",
        id: "group-1",
        turnId: "turn-1",
        messages: [{ id: "grouped-prompt" }],
      },
      { type: "message", message: { id: "direct-prompt" } },
    ] as unknown as RenderItem[];

    expect(isMessageRowRendered(items, "grouped-prompt")).toBe(false);
    expect(isMessageRowRendered(items, "direct-prompt")).toBe(true);
  });
});

const NAVIGATION_SESSION_ID = "navigation-current-session";
const OTHER_NAVIGATION_SESSION_ID = "navigation-other-session";
const MOBILE_NAVIGATION_PANEL_ID = "navigation-mobile-panel";

describe("cancelOlderTranscriptNavigation", () => {
  it("cancels pending older navigation for the current session", () => {
    vi.clearAllMocks();
    const consumePendingMessage = vi.fn();
    const cancelPendingMessage = vi.fn();
    const cancelPendingScrollToStart = vi.fn();
    const clearPendingScrollToStart = vi.fn();

    cancelOlderTranscriptNavigation({
      sessionId: NAVIGATION_SESSION_ID,
      pendingScrollTarget: {
        sessionId: NAVIGATION_SESSION_ID,
        messageId: "pending-message",
        token: 3,
        hostPanelId: MOBILE_NAVIGATION_PANEL_ID,
      },
      consumePendingMessage,
      cancelPendingMessage,
      cancelPendingScrollToStart,
      clearPendingScrollToStart,
    });

    expect(consumePendingMessage).toHaveBeenCalledWith("pending-message");
    expect(cancelPendingMessage).toHaveBeenCalledOnce();
    expect(cancelPendingScrollToStart).toHaveBeenCalledOnce();
    expect(clearPendingScrollToStart).toHaveBeenCalledOnce();
  });

  it("leaves another session's message targets untouched", () => {
    vi.clearAllMocks();
    const consumePendingMessage = vi.fn();
    const cancelPendingMessage = vi.fn();

    cancelOlderTranscriptNavigation({
      sessionId: NAVIGATION_SESSION_ID,
      pendingScrollTarget: {
        sessionId: OTHER_NAVIGATION_SESSION_ID,
        messageId: "other-pending-message",
        token: 4,
        hostPanelId: MOBILE_NAVIGATION_PANEL_ID,
      },
      pendingScrollToMessageId: "legacy-message",
      consumePendingMessage,
      cancelPendingMessage,
      cancelPendingScrollToStart: vi.fn(),
      clearPendingScrollToStart: vi.fn(),
    });

    expect(consumePendingMessage).not.toHaveBeenCalled();
    expect(cancelPendingMessage).not.toHaveBeenCalled();
  });
});

const FIRST_PROMPT_MESSAGE_ID = "first-prompt";

describe("usePendingScrollToStart", () => {
  it("cancels a queued target attempt before Jump to latest takes ownership", async () => {
    const scrollToMessage = vi.fn().mockReturnValue(true);
    const messageListRef = { current: { scrollToMessage, scrollToLatest: vi.fn() } };
    const onComplete = vi.fn();
    const { result } = renderHook(() =>
      usePendingScrollToStart({
        messageListRef,
        firstMessageId: FIRST_PROMPT_MESSAGE_ID,
        hasMore: false,
        pending: true,
        requestKey: 1,
        onComplete,
      }),
    );

    act(() => result.current());
    await flushFrames();

    expect(scrollToMessage).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("retries after the first prompt row is not mounted yet", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const scrollToMessage = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const messageListRef = { current: { scrollToMessage, scrollToLatest: vi.fn() } };
    const onComplete = vi.fn();

    renderHook(() =>
      usePendingScrollToStart({
        messageListRef,
        firstMessageId: FIRST_PROMPT_MESSAGE_ID,
        hasMore: false,
        pending: true,
        requestKey: 1,
        onComplete,
      }),
    );

    await flushFrames();
    expect(scrollToMessage).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(scrollToMessage).toHaveBeenCalledTimes(2);
    expect(scrollToMessage).toHaveBeenLastCalledWith(FIRST_PROMPT_MESSAGE_ID, {
      align: "start",
    });
    expect(onComplete).toHaveBeenCalledWith(true);
  });

  it("waits for pagination to finish before attempting the target", async () => {
    const messageListRef = { current: scrollHandle(true) };
    const onComplete = vi.fn();
    const { rerender } = renderHook(
      ({ hasMore }: { hasMore: boolean }) =>
        usePendingScrollToStart({
          messageListRef,
          firstMessageId: FIRST_PROMPT_MESSAGE_ID,
          hasMore,
          pending: true,
          requestKey: 1,
          onComplete,
        }),
      { initialProps: { hasMore: true } },
    );

    await flushFrames();
    expect(messageListRef.current?.scrollToMessage).not.toHaveBeenCalled();

    rerender({ hasMore: false });
    await flushFrames();
    expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledWith(FIRST_PROMPT_MESSAGE_ID, {
      align: "start",
    });
    expect(onComplete).toHaveBeenCalledWith(true);
  });
});

describe("usePendingMessageScroll cancellation", () => {
  it("invalidates an already queued prompt attempt synchronously", async () => {
    const scrollToMessage = vi.fn();
    const messageListRef = { current: scrollHandle(false) };
    messageListRef.current.scrollToMessage = scrollToMessage;
    const onConsumed = vi.fn();
    const { result, rerender } = renderHook(() =>
      usePendingMessageScroll({
        messageListRef,
        sessionId: "session-1",
        messageId: "message-1",
        onConsumed,
        readinessKey: "ready",
        isInitialMessagesLoading: false,
      }),
    );

    act(() => result.current.cancel());
    rerender();
    await flushFrames();

    expect(scrollToMessage).not.toHaveBeenCalled();
    expect(onConsumed).not.toHaveBeenCalled();
  });
});

let pendingFrames: Array<(() => void) | undefined> = [];

/** Runs two rounds of pending requestAnimationFrame callbacks inside act. */
async function flushFrames() {
  await act(async () => {
    const frames = pendingFrames.splice(0);
    for (const frame of frames) frame?.();
  });
  await act(async () => {
    const frames = pendingFrames.splice(0);
    for (const frame of frames) frame?.();
  });
}

const DELETED_MESSAGE_ID = "deleted";
const DELETED_TARGET_RESULT: LoadMessageWindowResult = {
  kind: "deleted-target",
  merged: false,
  current: true,
  targetFound: false,
};

/** Builds a MessageListHandle whose scrollToMessage mock returns the given value. */
function scrollHandle(returns: boolean): MessageListHandle {
  return { scrollToMessage: vi.fn(() => returns), scrollToLatest: vi.fn(() => true) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadMessageWindowAround).mockReset();
  pendingFrames = [];
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    pendingFrames.push(callback);
    return pendingFrames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    pendingFrames[id - 1] = undefined;
  });
  mockAppStoreState.messages.bySession["session-1"] = [{ id: "message-1" }];
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

afterEach(() => {
  act(() => {});
});

// eslint-disable-next-line max-lines-per-function -- pending-target request and timer regressions share one fixture.
describe("usePendingMessageScroll target loading", () => {
  it("loads an absent target and reasserts it after the transcript merge", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const targetMessage = { id: "target" };
    vi.mocked(loadMessageWindowAround).mockImplementationOnce(async () => {
      mockAppStoreState.messages.bySession["session-1"] = [targetMessage];
      return { kind: "merged", merged: true, current: true, targetFound: true };
    });
    const messageListRef = { current: scrollHandle(true) };
    const onConsumed = vi.fn();
    const { rerender } = renderHook(
      ({ readinessKey }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: "target",
          onConsumed,
          readinessKey,
          isInitialMessagesLoading: false,
        }),
      { initialProps: { readinessKey: "0" } },
    );

    messageListRef.current = scrollHandle(false);
    await flushFrames();
    expect(loadMessageWindowAround).toHaveBeenCalledWith(
      "session-1",
      "target",
      expect.any(Function),
      expect.anything(),
    );

    messageListRef.current = scrollHandle(true);
    rerender({ readinessKey: "1" });
    await flushFrames();
    expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledWith("target", {
      align: "start",
      behavior: "auto",
    });
    expect(onConsumed).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledTimes(2);
    expect(onConsumed).toHaveBeenCalledWith("target");
    vi.useRealTimers();
  });
  it("consumes a deleted mobile target when around loading settles before scroll", async () => {
    const pending = Promise.withResolvers<LoadMessageWindowResult>();
    vi.mocked(loadMessageWindowAround).mockReturnValue(pending.promise);
    mockAppStoreState.messages.bySession["session-1"] = [];
    const messageListRef = { current: scrollHandle(false) };
    const onConsumed = vi.fn();
    const { rerender } = renderHook(
      ({ readinessKey }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: DELETED_MESSAGE_ID,
          onConsumed,
          readinessKey,
          isInitialMessagesLoading: false,
        }),
      { initialProps: { readinessKey: "a" } },
    );

    await flushFrames();
    pending.resolve(DELETED_TARGET_RESULT);
    await act(async () => {
      await Promise.resolve();
    });
    messageListRef.current = scrollHandle(true);
    rerender({ readinessKey: "b" });
    await flushFrames();

    expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledTimes(1);
    expect(onConsumed).toHaveBeenCalledWith(DELETED_MESSAGE_ID);
  });

  it("handles mobile around results that settle after the first scroll", async () => {
    const pending = Promise.withResolvers<LoadMessageWindowResult>();
    vi.mocked(loadMessageWindowAround).mockReturnValue(pending.promise);
    mockAppStoreState.messages.bySession["session-1"] = [];
    const scrollToMessage = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const messageListRef = { current: { scrollToMessage, scrollToLatest: vi.fn() } };
    const onConsumed = vi.fn();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { rerender } = renderHook(
      ({ readinessKey }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: "target",
          onConsumed,
          readinessKey,
          isInitialMessagesLoading: false,
        }),
      { initialProps: { readinessKey: "a" } },
    );

    await flushFrames();
    messageListRef.current = { scrollToMessage, scrollToLatest: vi.fn() };
    scrollToMessage.mockReturnValue(true);
    rerender({ readinessKey: "b" });
    await flushFrames();
    expect(scrollToMessage).toHaveBeenCalledTimes(2);

    pending.resolve({ kind: "merged", merged: true, current: true, targetFound: true });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(scrollToMessage).toHaveBeenCalledTimes(3);
    expect(onConsumed).toHaveBeenCalledWith("target");
    vi.useRealTimers();
  });

  it("consumes a deleted mobile target after the first scroll", async () => {
    const pending = Promise.withResolvers<LoadMessageWindowResult>();
    vi.mocked(loadMessageWindowAround).mockReturnValue(pending.promise);
    mockAppStoreState.messages.bySession["session-1"] = [];
    const scrollToMessage = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const messageListRef = { current: { scrollToMessage, scrollToLatest: vi.fn() } };
    const onConsumed = vi.fn();
    const { rerender } = renderHook(
      ({ readinessKey }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: DELETED_MESSAGE_ID,
          onConsumed,
          readinessKey,
          isInitialMessagesLoading: false,
        }),
      { initialProps: { readinessKey: "a" } },
    );

    await flushFrames();
    messageListRef.current = { scrollToMessage, scrollToLatest: vi.fn() };
    scrollToMessage.mockReturnValue(true);
    rerender({ readinessKey: "b" });
    await flushFrames();
    pending.resolve(DELETED_TARGET_RESULT);
    await act(async () => {
      await Promise.resolve();
    });

    expect(scrollToMessage).toHaveBeenCalledTimes(2);
    expect(onConsumed).toHaveBeenCalledWith(DELETED_MESSAGE_ID);
  });

  it("ignores an obsolete mobile around-window settlement after target replacement", async () => {
    const first = Promise.withResolvers<LoadMessageWindowResult>();
    const second = Promise.withResolvers<LoadMessageWindowResult>();
    vi.mocked(loadMessageWindowAround)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    mockAppStoreState.messages.bySession["session-1"] = [];
    const targetA = {
      sessionId: "session-1",
      messageId: "message-a",
      token: 1,
      hostPanelId: "mobile-chat",
    };
    const targetB = { ...targetA, messageId: "message-b", token: 2 };
    const messageListRef = { current: scrollHandle(false) };
    const onConsumed = vi.fn();
    const { rerender } = renderHook(
      ({ target, readinessKey }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: null,
          target,
          onConsumed,
          readinessKey,
          isInitialMessagesLoading: false,
        }),
      { initialProps: { target: targetA, readinessKey: "a" } },
    );

    await flushFrames();
    rerender({ target: targetB, readinessKey: "b" });
    await flushFrames();
    expect(loadMessageWindowAround).toHaveBeenCalledTimes(2);

    first.resolve({ kind: "merged", merged: true, current: true, targetFound: true });
    await act(async () => {
      await Promise.resolve();
    });
    expect(onConsumed).not.toHaveBeenCalled();

    second.resolve(DELETED_TARGET_RESULT);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onConsumed).toHaveBeenCalledWith("message-b");
  });

  it("consumes a mobile target after a failed delayed reassertion", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.mocked(loadMessageWindowAround).mockImplementationOnce(async () => {
      mockAppStoreState.messages.bySession["session-1"] = [{ id: "message-a" }];
      return { kind: "merged", merged: true, current: true, targetFound: true };
    });
    mockAppStoreState.messages.bySession["session-1"] = [];
    const scrollToMessage = vi
      .fn()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValue(false);
    const messageListRef = { current: { scrollToMessage, scrollToLatest: vi.fn() } };
    const onConsumed = vi.fn();
    const { rerender } = renderHook(
      ({ readinessKey, messageId }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId,
          onConsumed,
          readinessKey,
          isInitialMessagesLoading: false,
        }),
      { initialProps: { readinessKey: "a", messageId: "message-a" as string | null } },
    );

    await flushFrames();
    await act(async () => {
      await Promise.resolve();
    });
    rerender({ readinessKey: "b", messageId: "message-a" });
    await flushFrames();
    expect(scrollToMessage).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(scrollToMessage).toHaveBeenCalledTimes(3);
    expect(onConsumed).toHaveBeenCalledWith("message-a");

    rerender({ readinessKey: "c", messageId: null });
    await flushFrames();
    expect(scrollToMessage).toHaveBeenCalledTimes(3);
  });
  it("consumes an already loaded target in one pass", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const messageListRef = { current: scrollHandle(true) };
    const onConsumed = vi.fn();

    renderHook(() =>
      usePendingMessageScroll({
        messageListRef,
        sessionId: "session-1",
        messageId: "message-1",
        onConsumed,
        readinessKey: "0",
        isInitialMessagesLoading: false,
      }),
    );
    await flushFrames();

    expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledTimes(1);
    expect(onConsumed).toHaveBeenCalledWith("message-1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledTimes(1);
  });
  it("remains active after StrictMode effect replay", async () => {
    const messageListRef = { current: scrollHandle(true) };
    const onConsumed = vi.fn();
    renderHook(
      () =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: "message-1",
          onConsumed,
          readinessKey: "0",
          isInitialMessagesLoading: false,
        }),
      { wrapper: StrictMode },
    );
    await flushFrames();
    expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledTimes(1);
    expect(onConsumed).toHaveBeenCalledWith("message-1");
  });

  it("does not scroll or load while a pending host is hidden", async () => {
    const messageListRef = { current: scrollHandle(false) };
    const onConsumed = vi.fn();
    const { rerender } = renderHook(
      ({ isVisible }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: "missing",
          onConsumed,
          readinessKey: "0",
          isInitialMessagesLoading: false,
          isVisible,
        }),
      { initialProps: { isVisible: false } },
    );

    await flushFrames();
    expect(messageListRef.current?.scrollToMessage).not.toHaveBeenCalled();
    expect(loadMessageWindowAround).not.toHaveBeenCalled();

    messageListRef.current = scrollHandle(true);
    rerender({ isVisible: true });
    await flushFrames();
    expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledWith("missing", {
      align: "start",
      behavior: "auto",
    });
  });
  it("settles a local deleted target while the panel is hidden", async () => {
    const pending = Promise.withResolvers<LoadMessageWindowResult>();
    vi.mocked(loadMessageWindowAround).mockReturnValueOnce(pending.promise);
    mockAppStoreState.messages.bySession["session-1"] = [];
    const messageListRef = { current: scrollHandle(false) };
    const onConsumed = vi.fn();
    const localTarget: PendingMessageScrollTarget = {
      sessionId: "session-1",
      messageId: "missing",
      token: 12,
      hostPanelId: "pending",
    };
    const { rerender } = renderHook(
      ({ isVisible }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: null,
          target: localTarget,
          onConsumed,
          readinessKey: "0",
          isInitialMessagesLoading: false,
          isVisible,
          settlementMode: "identity",
        }),
      { initialProps: { isVisible: true } },
    );
    await flushFrames();
    rerender({ isVisible: false });
    await act(async () => pending.resolve(DELETED_TARGET_RESULT));
    expect(onConsumed).toHaveBeenCalledExactlyOnceWith("missing");
  });
  it("defers a pending around request until initial transcript loading settles", async () => {
    mockAppStoreState.messages.bySession["session-1"] = [];
    vi.mocked(loadMessageWindowAround).mockReturnValue(new Promise(() => {}));
    const messageListRef = { current: scrollHandle(false) };
    const { rerender } = renderHook(
      ({ isInitialMessagesLoading }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: "missing",
          readinessKey: "0",
          onConsumed: vi.fn(),
          isInitialMessagesLoading,
        }),
      { initialProps: { isInitialMessagesLoading: true } },
    );

    await flushFrames();
    expect(loadMessageWindowAround).not.toHaveBeenCalled();

    rerender({ isInitialMessagesLoading: false });
    await flushFrames();
    expect(loadMessageWindowAround).toHaveBeenCalledTimes(1);
  });
  it("rejects a target owned by another host session", async () => {
    const messageListRef = { current: scrollHandle(false) };
    const onConsumed = vi.fn();
    const target: PendingMessageScrollTarget = {
      sessionId: "session-a",
      messageId: "message-a",
      token: 3,
      hostPanelId: "mobile-chat",
    };

    renderHook(() =>
      usePendingMessageScroll({
        messageListRef,
        sessionId: "session-b",
        messageId: null,
        target,
        onConsumed,
        readinessKey: "0",
        isInitialMessagesLoading: false,
      }),
    );
    await flushFrames();

    expect(messageListRef.current?.scrollToMessage).not.toHaveBeenCalled();
    expect(loadMessageWindowAround).not.toHaveBeenCalled();
    expect(onConsumed).toHaveBeenCalledWith("message-a");
  });

  it("cancels a failed around request without leaving a stuck mobile target", async () => {
    vi.mocked(loadMessageWindowAround).mockRejectedValueOnce(new Error("offline"));
    const messageListRef = { current: scrollHandle(false) };
    const onConsumed = vi.fn();
    renderHook(() =>
      usePendingMessageScroll({
        messageListRef,
        sessionId: "session-1",
        messageId: "target",
        onConsumed,
        readinessKey: "0",
        isInitialMessagesLoading: false,
      }),
    );

    await flushFrames();
    await waitFor(() => expect(onConsumed).toHaveBeenCalledWith("target"));
    expect(loadMessageWindowAround).toHaveBeenCalledTimes(1);
  });
  it("invalidates an around request synchronously when its host session changes", async () => {
    const pending = Promise.withResolvers<LoadMessageWindowResult>();
    let requestGuard: (() => boolean) | undefined;
    vi.mocked(loadMessageWindowAround).mockImplementationOnce((_sessionId, _messageId, guard) => {
      requestGuard = guard;
      return pending.promise;
    });
    mockAppStoreState.messages.bySession["session-1"] = [];
    const scrollToMessage = vi.fn(() => false);
    const messageListRef = {
      current: { scrollToMessage, scrollToLatest: vi.fn(() => true) },
    };
    const onConsumed = vi.fn();
    const guardedAtHostChange: boolean[] = [];
    const localTarget: PendingMessageScrollTarget = {
      sessionId: "session-1",
      messageId: "target",
      token: 9,
      hostPanelId: "pending",
      generation: 0,
    };
    const { rerender } = renderHook(
      ({ sessionId }) => {
        usePendingMessageScroll({
          messageListRef,
          sessionId,
          messageId: null,
          target: localTarget,
          onConsumed,
          readinessKey: "0",
          isInitialMessagesLoading: false,
        });
        useLayoutEffect(() => {
          if (sessionId === "session-2") guardedAtHostChange.push(requestGuard?.() ?? true);
        }, [sessionId]);
      },
      { initialProps: { sessionId: "session-1" } },
    );

    await flushFrames();
    expect(loadMessageWindowAround).toHaveBeenCalledTimes(1);

    rerender({ sessionId: "session-2" });
    expect(guardedAtHostChange).toEqual([false]);
    const scrollCountAfterSwitch = scrollToMessage.mock.calls.length;
    const consumptionCountAfterSwitch = onConsumed.mock.calls.length;
    pending.resolve({ kind: "merged", merged: true, current: true, targetFound: true });
    await act(async () => {
      await Promise.resolve();
    });
    expect(onConsumed).toHaveBeenCalledTimes(consumptionCountAfterSwitch);
    expect(scrollToMessage).toHaveBeenCalledTimes(scrollCountAfterSwitch);
  });
  it("invalidates an around request when the same session id has a new generation", async () => {
    const pending = Promise.withResolvers<LoadMessageWindowResult>();
    let requestGuard: (() => boolean) | undefined;
    vi.mocked(loadMessageWindowAround).mockImplementationOnce((_sessionId, _messageId, guard) => {
      requestGuard = guard;
      return pending.promise;
    });
    mockAppStoreState.messages.bySession["session-1"] = [];
    const scrollToMessage = vi.fn(() => false);
    const messageListRef = {
      current: { scrollToMessage, scrollToLatest: vi.fn(() => true) },
    };
    const onConsumed = vi.fn();
    const guardedAtGenerationChange: boolean[] = [];
    const localTarget: PendingMessageScrollTarget = {
      sessionId: "session-1",
      messageId: "target",
      token: 10,
      hostPanelId: "pending",
      generation: 0,
    };
    const { rerender } = renderHook(
      ({ generation }) => {
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: null,
          target: localTarget,
          onConsumed,
          readinessKey: "0",
          isInitialMessagesLoading: false,
        });
        useLayoutEffect(() => {
          if (generation === 1) guardedAtGenerationChange.push(requestGuard?.() ?? true);
        }, [generation]);
      },
      { initialProps: { generation: 0 } },
    );

    await flushFrames();
    expect(loadMessageWindowAround).toHaveBeenCalledTimes(1);

    mockAppStoreState.messagePrompts.generationBySession["session-1"] = 1;
    rerender({ generation: 1 });
    expect(guardedAtGenerationChange).toEqual([false]);
    const scrollCountAfterGenerationChange = scrollToMessage.mock.calls.length;
    const consumptionCountAfterGenerationChange = onConsumed.mock.calls.length;
    pending.resolve({ kind: "merged", merged: true, current: true, targetFound: true });
    await act(async () => {
      await Promise.resolve();
    });
    expect(onConsumed).toHaveBeenCalledTimes(consumptionCountAfterGenerationChange);
    expect(scrollToMessage).toHaveBeenCalledTimes(scrollCountAfterGenerationChange);
  });

  it("keeps the request guard valid when transcript readiness changes mid-request", async () => {
    const pending = Promise.withResolvers<LoadMessageWindowResult>();
    vi.mocked(loadMessageWindowAround).mockReturnValueOnce(pending.promise);
    const messageListRef = { current: scrollHandle(false) };
    const onConsumed = vi.fn();
    const { rerender } = renderHook(
      ({ readinessKey }) =>
        usePendingMessageScroll({
          messageListRef,
          sessionId: "session-1",
          messageId: "target",
          onConsumed,
          readinessKey,
          isInitialMessagesLoading: false,
        }),
      { initialProps: { readinessKey: "0" } },
    );

    await flushFrames();
    rerender({ readinessKey: "1" });
    await flushFrames();
    expect(loadMessageWindowAround).toHaveBeenCalledTimes(1);

    pending.reject(new Error("offline"));
    await waitFor(() => expect(onConsumed).toHaveBeenCalledWith("target"));
  });
});

it("does not consume a mobile target after leaving and returning to Chat", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  mockAppStoreState.messages.bySession["session-1"] = [];
  vi.mocked(loadMessageWindowAround).mockImplementationOnce(async () => {
    mockAppStoreState.messages.bySession["session-1"] = [{ id: "mobile-target" }];
    return { kind: "merged", merged: true, current: true, targetFound: true };
  });
  const mobileTarget = {
    sessionId: "session-1",
    messageId: "mobile-target",
    token: 11,
    hostPanelId: "mobile-chat",
  };
  const messageListRef = { current: scrollHandle(false) };
  const onConsumed = vi.fn();
  const { rerender } = renderHook(
    ({ target, isVisible, readinessKey }) =>
      usePendingMessageScroll({
        messageListRef,
        sessionId: "session-1",
        messageId: null,
        target,
        onConsumed,
        readinessKey,
        isInitialMessagesLoading: false,
        isVisible,
      }),
    {
      initialProps: {
        target: mobileTarget as PendingMessageScrollTarget | null,
        isVisible: true,
        readinessKey: "0",
      },
    },
  );

  await flushFrames();
  await act(async () => {
    await Promise.resolve();
  });
  messageListRef.current = scrollHandle(true);
  rerender({ target: mobileTarget, isVisible: true, readinessKey: "1" });
  await flushFrames();
  expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledTimes(1);

  rerender({ target: null, isVisible: false, readinessKey: "2" });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
  rerender({ target: null, isVisible: true, readinessKey: "3" });
  await flushFrames();
  expect(messageListRef.current?.scrollToMessage).toHaveBeenCalledTimes(1);
  expect(onConsumed).not.toHaveBeenCalled();
});

// eslint-disable-next-line max-lines-per-function -- Canonical-host lifecycle regressions share one focused harness.
