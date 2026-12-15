import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ASSISTANT_WIDTH_STORAGE_KEY, useAssistantPanelWidth } from "./use-assistant-panel-width";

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
