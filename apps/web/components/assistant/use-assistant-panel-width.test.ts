import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ASSISTANT_CHAT_WIDTH_STORAGE_KEY,
  ASSISTANT_WIDTH_STORAGE_KEY,
  useAssistantChatWidth,
  useAssistantPanelWidth,
} from "./use-assistant-panel-width";

beforeEach(() => localStorage.clear());

describe("useAssistantPanelWidth", () => {
  it("uses the docked panel width under its own storage key", () => {
    const { result } = renderHook(() => useAssistantPanelWidth());
    expect(result.current.widthPx).toBe(440);
    expect(ASSISTANT_WIDTH_STORAGE_KEY).toBe("kandev.assistant.width");
  });

  it("restores a stored width and persists a change without touching the board's key", () => {
    localStorage.setItem(ASSISTANT_WIDTH_STORAGE_KEY, JSON.stringify(640));
    const { result } = renderHook(() => useAssistantPanelWidth());
    expect(result.current.widthPx).toBe(640);
    act(() => result.current.updateWidth(720));
    expect(result.current.widthPx).toBe(720);
    expect(JSON.parse(localStorage.getItem(ASSISTANT_WIDTH_STORAGE_KEY) ?? "")).toBe(720);
    expect(localStorage.length).toBe(1);
  });

  it("ignores a corrupt stored value", () => {
    localStorage.setItem(ASSISTANT_WIDTH_STORAGE_KEY, JSON.stringify("wide"));
    const { result } = renderHook(() => useAssistantPanelWidth());
    expect(result.current.widthPx).toBe(440);
  });
});

// @covers AC-TASKS-COMMAND-CENTER-002.7
describe("useAssistantChatWidth", () => {
  it("returns undefined until the user drags a custom width", () => {
    const { result } = renderHook(() => useAssistantChatWidth());
    expect(result.current.widthPx).toBeUndefined();
    expect(ASSISTANT_CHAT_WIDTH_STORAGE_KEY).toBe("kandev.assistant.chat.width");
  });

  it("persists and restores a dragged chat width without altering copilot width", () => {
    const { result, unmount } = renderHook(() => useAssistantChatWidth());
    act(() => result.current.updateWidth(580));
    expect(result.current.widthPx).toBe(580);
    unmount();

    const reopened = renderHook(() => useAssistantChatWidth());
    expect(reopened.result.current.widthPx).toBe(580);
    expect(localStorage.getItem(ASSISTANT_WIDTH_STORAGE_KEY)).toBeNull();
  });

  it("ignores invalid stored values and falls back to default half-width", () => {
    localStorage.setItem(ASSISTANT_CHAT_WIDTH_STORAGE_KEY, JSON.stringify(-10));
    const { result } = renderHook(() => useAssistantChatWidth());
    expect(result.current.widthPx).toBeUndefined();
  });
});
