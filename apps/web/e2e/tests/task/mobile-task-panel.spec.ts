import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

test("task sheet expands and closes without losing the task list", async ({
  testPage: page,
  apiClient,
  seedData,
}) => {
  await apiClient.createTask(seedData.workspaceId, "Mobile panel task", {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
  });
  await page.goto("/tasks");
  const row = page.getByTestId("tasks-list-row").filter({ hasText: "Mobile panel task" });
  await row.tap();
  const frame = page.getByTestId("assistant-panel");
  await expect(frame).toHaveAttribute("data-mode", "sheet");
  await expect(frame.getByTestId("task-thread-title")).toHaveText("Mobile panel task");
  await frame.getByTestId("task-panel-handle").tap();
  await expect(frame).toHaveAttribute("data-mode", "fullscreen");
  await assertNoDocumentHorizontalOverflow(page);
  await frame.getByTestId("task-panel-close").tap();
  await expect(row).toBeVisible();
  await expect(frame).toHaveCount(0);
});
