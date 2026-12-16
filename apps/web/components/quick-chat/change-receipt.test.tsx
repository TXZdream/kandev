import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { StateProvider } from "@/components/state-provider";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { ChangeReceipt } from "./change-receipts";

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
