import { test, expect } from "../../fixtures/office-fixture";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

test("phone reads formatted descriptions and edits their source", async ({
  testPage,
  apiClient,
  officeSeed,
}) => {
  const description = "## Scope\n\n| Status |\n| --- |\n| Ready |";
  const task = await apiClient.createTask(officeSeed.workspaceId, "Mobile brief", {
    workflow_id: officeSeed.workflowId,
    description,
  });
  await testPage.goto(`/office/tasks/${task.id}`);
  const view = testPage.getByTestId("office-task-description");
  await expect(view.getByRole("cell", { name: "Ready" })).toBeVisible();
  await assertNoDocumentHorizontalOverflow(testPage);
  await testPage.getByTestId("office-task-description-edit").tap();
  await expect(testPage.getByTestId("office-task-description-textarea")).toHaveValue(description);
  await testPage.getByTestId("office-task-description-cancel").tap();
  await expect(view.getByRole("heading", { name: "Scope" })).toBeVisible();
});
