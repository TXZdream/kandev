import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ApiError, fetchJson } from "@/lib/api/client";
import { notifyChatChanged, useAgentChatStatuses, useMarkChatRead } from "./use-agent-chat-status";
vi.mock("@/components/state-provider", () => ({ useAppStore: () => "manager" }));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  fetchJson: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

it("keeps unread state through a transient error and clears it after access is revoked", async () => {
  const fetch = vi.mocked(fetchJson);
  fetch.mockResolvedValueOnce({ agent: { status: "finished", reply_id: "r1" } });
  const { result } = renderHook(() => useAgentChatStatuses("workspace"));
  const current = () => result.current("agent", "/chat");
  await waitFor(() => expect(current().unread).toBe(true));
  fetch.mockRejectedValueOnce(new ApiError("unavailable", 503, null));
  await act(async () => notifyChatChanged());
  expect(current().unread).toBe(true);
  fetch.mockRejectedValueOnce(new ApiError("denied", 403, null));
  await act(async () => notifyChatChanged());
  expect(current()).toEqual({ status: undefined, unread: false });
});

it("marks only the focused, visible conversation as read", () => {
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  renderHook(() => useMarkChatRead("/chat", "r1"));
  expect(localStorage.length).toBe(0);
  vi.mocked(document.hasFocus).mockReturnValue(true);
  act(() => window.dispatchEvent(new Event("focus")));
  expect(localStorage.getItem("office-agent-chat-read:manager:/chat")).toBe("r1");
});

it("coalesces a burst of invalidations and ignores stale success after denial", async () => {
  const fetch = vi.mocked(fetchJson);
  fetch.mockClear();
  const pending = Promise.withResolvers<unknown>();
  fetch.mockReturnValueOnce(pending.promise).mockRejectedValue(new ApiError("denied", 403, null));
  const { result } = renderHook(() => useAgentChatStatuses("workspace"));
  await act(async () => {
    notifyChatChanged();
    notifyChatChanged();
    notifyChatChanged();
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  await act(async () => pending.resolve({ agent: { reply_id: "old" } }));
  expect(result.current("agent", "/chat").unread).toBe(false);
});
