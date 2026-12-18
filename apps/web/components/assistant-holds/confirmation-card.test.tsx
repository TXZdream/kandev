import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { StateProvider } from "@/components/state-provider";
import { ApiError } from "@/lib/api/client";
import { resolveAssistantHold } from "@/lib/api/domains/assistant-hold-api";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import { ConfirmationCard } from "./confirmation-card";

const HOLD_CONFIRM_TEST_ID = "hold-confirm";

vi.mock("@/lib/api/domains/assistant-hold-api", () => ({ resolveAssistantHold: vi.fn() }));
afterEach(() => cleanup());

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
  fireEvent.click(screen.getByTestId(HOLD_CONFIRM_TEST_ID));
  expect((await screen.findByRole("status")).textContent).toContain("permission to message");
  fireEvent.click(screen.getByTestId(HOLD_CONFIRM_TEST_ID));
  await screen.findByText("Done");
  expect(screen.queryByTestId(HOLD_CONFIRM_TEST_ID)).toBeNull();
});

// @covers AC-TASKS-COMMAND-CENTER-001.6
it("uses 2px ink outline, equal-weight outline Cancel, and AA dark destructive Confirm", () => {
  const hold: AssistantHold = {
    id: "decision-style",
    workspace_id: "ws",
    task_id: "task",
    session_id: "session",
    action: "mcp.archive_task",
    summary: "Archive task",
    status: "held",
    affected: [{ kind: "task", id: "t-1", name: "Fix login" }],
    created_at: "2026-12-10T09:00:00Z",
  };
  render(
    <StateProvider>
      <ConfirmationCard hold={hold} />
    </StateProvider>,
  );
  const card = screen.getByTestId("confirmation-card");
  expect(card.className).toContain("border-2");
  expect(card.className).toContain("border-ink-rule");
  const confirm = screen.getByTestId(HOLD_CONFIRM_TEST_ID);
  expect(confirm.className).not.toContain("dark:text-red-300");
  const cancel = screen.getByTestId("hold-cancel");
  expect(cancel.getAttribute("data-variant")).toBe("outline");
});

it("previews the manual link without suggesting a run", () => {
  const hold: AssistantHold = {
    id: "link",
    workspace_id: "w",
    task_id: "t",
    session_id: "s",
    action: "mcp.link_column_automation",
    summary: "Link",
    status: "held",
    created_at: "2026-12-10T09:00:00Z",
    affected: [
      { kind: "column_automation", id: "a", name: "Release checks" },
      { kind: "workflow", id: "w1", name: "Train" },
      { kind: "workflow_step", id: "s1", name: "Ready" },
      { kind: "column_label", id: "manual", name: "Deploy" },
    ],
  };
  render(
    <StateProvider>
      <ConfirmationCard hold={hold} />
    </StateProvider>,
  );
  const card = screen.getByTestId("confirmation-card");
  for (const name of [
    "Release checks",
    "Train",
    "Ready",
    "Deploy",
    "Link existing automation",
    "does not start a run",
  ])
    expect(card.textContent).toContain(name);
});
