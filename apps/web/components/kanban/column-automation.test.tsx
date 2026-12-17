import { afterEach, expect, it, vi } from "vitest";
import {
  ColumnMoveContext,
  columnState,
  eligibleForColumn,
} from "@/hooks/domains/kanban/use-column-automations";
import type { Automation } from "@/lib/types/automation";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ColumnProvider, ColumnActions } from "./column-automation";
import { useContext } from "react";
const api = vi.hoisted(() => ({
  listColumnActions: vi.fn(),
  startColumnAction: vi.fn(),
  push: vi.fn(),
  info: vi.fn(),
}));
vi.mock("@/lib/api/domains/automation-api", () => api);
vi.mock("@/lib/routing/client-router", () => ({ useRouter: () => ({ push: api.push }) }));
vi.mock("@/components/state-provider", () => ({ useAppStore: () => undefined }));
vi.mock("@/components/runs/use-automation-run-recorded", () => ({
  useAutomationRunRecorded: () => {},
}));
vi.mock("@/lib/toast/sonner", () => ({
  toast: { info: api.info, error: vi.fn(), success: vi.fn() },
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const confirmButton = "confirm-column-action";
const action = {
  id: "a",
  trigger: "tr",
  name: "Release",
  label: "Deploy",
  step: "s",
  version: 1,
  enabled: true,
  mode: "manual",
  busy: 1,
  run: "r",
  task: "old",
  status: "WAITING_FOR_INPUT",
};
function Hint() {
  const moved = useContext(ColumnMoveContext);
  return <button onClick={() => moved?.("s")}>Move</button>;
}
async function mount() {
  api.listColumnActions.mockResolvedValue([action]);
  render(
    <ColumnProvider workspace="w">
      <Hint />
      <ColumnActions step={{ id: "s", title: "Ready", color: "" }} tasks={[]} />
    </ColumnProvider>,
  );
  return screen.findByRole("button", { name: "Deploy" });
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("shows lifecycle status for automatic actions", () => {
  expect(columnState("WAITING_FOR_INPUT", 1)).toBe("waiting");
  expect(columnState("succeeded", 1)).toBe("running");
  expect(columnState("FAILED", 0)).toBe("failed");
  expect(columnState("skipped", 0)).toBe("skipped");
});
it("only offers normal tasks targeting this step", () => {
  const a = { task_mode: "normal_task", workflow_step_id: "s" } as Automation;
  expect(eligibleForColumn(a, "s")).toBe(true);
  expect(eligibleForColumn(a, "other")).toBe(false);
  expect(eligibleForColumn({ ...a, task_mode: "automation_run" }, "s")).toBe(false);
});
it("keeps the manual label and checks active work before offering navigation", async () => {
  const button = await mount();
  expect(screen.queryByText("kanban:columnStatus.waiting")).toBeNull();
  fireEvent.click(button);
  fireEvent.click(await screen.findByTestId("open-column-work"));
  expect(api.push).toHaveBeenCalledWith("/t/old");
  expect(api.startColumnAction).not.toHaveBeenCalled();
});
it("checks again, cancels without firing and rejects a stale binding", async () => {
  const button = await mount();
  api.listColumnActions.mockResolvedValue([{ ...action, busy: 0 }]);
  fireEvent.click(button);
  await screen.findByTestId(confirmButton);
  fireEvent.click(screen.getByText("common:cancel"));
  api.listColumnActions.mockResolvedValue([]);
  fireEvent.click(button);
  await screen.findByText("kanban:columnDisabled");
  expect(screen.queryByTestId(confirmButton)).toBeNull();
  expect(api.startColumnAction).not.toHaveBeenCalled();
});
it("checks move hints and ignores responses after cancellation", async () => {
  await mount();
  fireEvent.click(screen.getByText("Move"));
  await waitFor(() => expect(api.info).toHaveBeenCalled());
  const { action: hint } = api.info.mock.calls[0][1];
  let resolve!: (rows: unknown[]) => void;
  api.listColumnActions.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  hint.onClick();
  fireEvent.click(await screen.findByText("common:cancel"));
  resolve([{ ...action, busy: 0 }]);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.startColumnAction).not.toHaveBeenCalled();
});

it("retries a failed check without submitting and requires confirmation after uncertain delivery", async () => {
  const button = await mount();
  api.listColumnActions
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue([{ ...action, busy: 0 }]);
  fireEvent.click(button);
  fireEvent.click(await screen.findByText("kanban:columnRetry"));
  const submit = await screen.findByTestId(confirmButton);
  expect(api.startColumnAction).not.toHaveBeenCalled();
  api.startColumnAction.mockRejectedValueOnce(new Error("timeout"));
  fireEvent.click(submit);
  await screen.findByText("kanban:columnUnknown");
  fireEvent.click(screen.getByText("kanban:columnRetry"));
  await screen.findByTestId(confirmButton);
  expect(api.startColumnAction).toHaveBeenCalledTimes(1);
});
it("rejects changed revisions and lost permissions", async () => {
  const button = await mount();
  for (const change of [{ version: 2 }, { enabled: false }]) {
    api.listColumnActions.mockResolvedValueOnce([{ ...action, busy: 0, ...change }]);
    fireEvent.click(button);
    await screen.findByText("kanban:columnDisabled");
    fireEvent.click(screen.getByText("common:cancel"));
  }
  expect(api.startColumnAction).not.toHaveBeenCalled();
});
