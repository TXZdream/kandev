import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useTodayDraft } from "./use-today-draft";

describe("useTodayDraft", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("restores an unsent goal after the page unmounts, per workspace", () => {
    const first = renderHook(() => useTodayDraft("ws-1"));
    act(() => first.result.current[1]("Add a health check"));
    first.unmount();

    expect(renderHook(() => useTodayDraft("ws-1")).result.current[0]).toBe("Add a health check");
    expect(renderHook(() => useTodayDraft("ws-2")).result.current[0]).toBe("");
  });

  it("forgets the goal once it is cleared", () => {
    const first = renderHook(() => useTodayDraft("ws-1"));
    act(() => first.result.current[1]("Draft"));
    act(() => first.result.current[1](""));
    first.unmount();
    expect(renderHook(() => useTodayDraft("ws-1")).result.current[0]).toBe("");
  });
});
