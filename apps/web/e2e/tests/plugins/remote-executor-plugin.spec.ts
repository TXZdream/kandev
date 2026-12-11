import { expect, test } from "../../fixtures/test-base";
import { KanbanPage } from "../../pages/kanban-page";

test("built-in executor selection works when no provider plugin is installed", async ({
  apiClient,
  testPage,
}) => {
  const { executors } = await apiClient.listExecutors();
  expect(executors.some((executor) => executor.provider)).toBe(false);
  const worktreeProfile = executors.find((executor) => executor.type === "worktree")?.profiles?.[0];
  expect(worktreeProfile, "the built-in worktree profile must remain available").toBeDefined();

  const kanban = new KanbanPage(testPage);
  await kanban.goto();
  await kanban.createTaskButton.first().click();
  const dialog = testPage.getByTestId("create-task-dialog");
  const selector = dialog.getByTestId("executor-profile-selector");
  await expect(selector).toBeVisible();
  await selector.click();
  const option = testPage.getByRole("option", { name: worktreeProfile!.name });
  await expect(option).toBeVisible();
  await option.click();
  await expect(selector).toContainText(worktreeProfile!.name);
});
