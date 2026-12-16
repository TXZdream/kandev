import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StateProvider } from "@/components/state-provider";
import { ApiError } from "@/lib/api/client";
import { resolveAssistantHold } from "@/lib/api/domains/assistant-hold-api";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import { ConfirmationCard } from "./confirmation-card";

vi.mock("@/lib/api/domains/assistant-hold-api", () => ({ resolveAssistantHold: vi.fn() }));

it("explains a permission denial and accepts a retry after access changes", async () => {
  const hold: AssistantHold = {
    id: "decision",
    workspace_id: "ws",
    task_id: "task",
    session_id: "session",
    action: "mcp.invoke_plugin_tool",
    summary: "Run plugin tool",
    status: "held",
    affected: [{ kind: "plugin_tool", id: "publisher/send" }],
    created_at: "2026-12-10T09:00:00Z",
  };
  vi.mocked(resolveAssistantHold)
    .mockRejectedValueOnce(new ApiError("Forbidden", 403, null))
    .mockResolvedValueOnce({ ...hold, status: "confirmed" });
  render(
    <StateProvider>
      <ConfirmationCard hold={hold} />
    </StateProvider>,
  );
  fireEvent.click(screen.getByTestId("hold-confirm"));
  expect((await screen.findByRole("status")).textContent).toContain("permission to message");
  fireEvent.click(screen.getByTestId("hold-confirm"));
  await screen.findByText("Done");
  expect(screen.queryByTestId("hold-confirm")).toBeNull();
});
