import { useEffect } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { StateProvider, useAppStoreApi } from "@/components/state-provider";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { ChangeReceipt, ChangeReceipts } from "./change-receipts";

afterEach(() => cleanup());

it("shows a history acknowledgement without a live conversation subscription", () => {
  const change: WorkspaceChange = {
    id: "edit",
    workspace_id: "ws",
    actor_user_id: "user",
    source: "assistant",
    kind: "workflow_step.update",
    container_id: "workflow",
    resource_id: "stage",
    before: { name: "Review" },
    after: { name: "Review" },
    status: "applied",
    created_at: "2026-12-10T09:00:00Z",
  };
  const row = (fields: Partial<WorkspaceChange>) => (
    <StateProvider>
      <ul>
        <ChangeReceipt change={{ ...change, ...fields }} />
      </ul>
    </StateProvider>
  );
  const { rerender } = render(row({}));
  expect(screen.queryByRole("status")).toBeNull();
  rerender(row({ applying: true }));
  expect(screen.getByRole("status").textContent).toContain("Applying");
  rerender(row({ apply_failed: true }));
  expect(screen.getByRole("status").textContent).toContain("Could not confirm");
  rerender(row({ apply_effective: true }));
  expect(screen.getByRole("status").textContent).toBe("Applied");
  rerender(row({ status: "undone", apply_effective: true }));
  expect(screen.queryByRole("status")).toBeNull();
});

// @covers AC-TASKS-COMMAND-CENTER-001.3
it("renders collapsed Recent changes disclosure and uses localized None instead of empty-set symbol", () => {
  const change: WorkspaceChange = {
    id: "edit-empty",
    workspace_id: "ws",
    session_id: "sess-1",
    actor_user_id: "user",
    source: "assistant",
    kind: "task.update",
    container_id: "ws",
    resource_id: "task-1",
    before: { title: "" },
    after: { title: "Fix login", task_title: "Fix login" },
    status: "applied",
    created_at: "2026-12-10T09:00:00Z",
  };
  function Harness({ items }: { items: WorkspaceChange[] }) {
    const storeApi = useAppStoreApi();
    useEffect(() => {
      for (const item of items) {
        storeApi.getState().upsertWorkspaceChange(item);
      }
    }, [items, storeApi]);
    return <ChangeReceipts workspaceId="ws" sessionId="sess-1" />;
  }
  const { rerender } = render(
    <StateProvider>
      <Harness items={[]} />
    </StateProvider>,
  );
  expect(screen.queryByTestId("change-receipts-toggle")).toBeNull();

  rerender(
    <StateProvider>
      <Harness items={[change]} />
    </StateProvider>,
  );
  const toggle = screen.getByTestId("change-receipts-toggle");
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByTestId("change-receipt")).toBeNull();

  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByTestId("change-receipt").textContent).toContain("None");
  expect(screen.getByTestId("change-receipt").textContent).not.toContain("∅");
});
