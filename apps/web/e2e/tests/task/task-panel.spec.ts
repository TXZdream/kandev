import { test, expect } from "../../fixtures/test-base";
import { KanbanPage } from "../../pages/kanban-page";

test("task list keeps its place across panel changes and Back", async ({
  testPage: page,
  apiClient,
  seedData,
}) => {
  for (const title of ["First brief", "Second brief"])
    await apiClient.createTask(seedData.workspaceId, title, {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      description: "## Scope",
    });
  await page.goto("/tasks");
  const row = (name: string) => page.getByTestId("tasks-list-row").filter({ hasText: name });
  await row("First brief").press("Enter");
  const panel = page.getByTestId("task-conversation-panel");
  await expect(panel.getByTestId("task-thread-title")).toHaveText("First brief");
  await expect(row("Second brief")).toBeVisible();
  await panel.getByTestId("task-thread-tab-details").click();
  await expect(panel.getByRole("heading", { name: "Scope" })).toBeVisible();
  await row("Second brief").click();
  await expect(panel.getByTestId("task-thread-title")).toHaveText("Second brief");
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(row("First brief")).toBeVisible();
  await page.goForward();
  await expect(panel.getByTestId("task-thread-title")).toHaveText("Second brief");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});
test("ordinary board and sidebar clicks keep the board visible", async ({
  testPage: page,
  apiClient,
  seedData,
}) => {
  const task = await apiClient.createTask(seedData.workspaceId, "Panel board task", {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
  });
  const board = new KanbanPage(page);
  await apiClient.saveUserSettings({ enable_preview_on_click: false });
  await board.goto();
  await board.taskCardByTitle(task.title).click();
  const panel = page.getByTestId("task-conversation-panel");
  await expect(panel.getByTestId("task-thread-title")).toHaveText(task.title);
  await panel.getByTestId("task-panel-close").click();
  await expect(panel).toHaveCount(0);
  await page.getByTestId("sidebar-task-item").filter({ hasText: task.title }).first().click();
  await expect(panel.getByTestId("task-thread-title")).toHaveText(task.title);
  await expect(board.taskCardByTitle(task.title)).toBeVisible();
  await panel.getByTestId("task-panel-full").click();
  await expect(page).toHaveURL(new RegExp("/t/" + task.id));
  await expect(panel).toHaveCount(0);
});

test("status changes alone do not raise an unread reminder", async ({
  testPage: page,
  apiClient,
  seedData,
}) => {
  const task = await apiClient.createTask(seedData.workspaceId, "Status changes", {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
  });
  await page.goto("/tasks");
  const row = page.getByTestId("tasks-list-row").filter({ hasText: task.title });
  const dot = row.getByTestId("task-unread-dot");
  await expect(row).toBeVisible();
  await expect(dot).toHaveCount(0);
  await apiClient.updateTaskState(task.id, "REVIEW");
  await page.reload();
  await expect(row).toBeVisible();
  await expect(dot).toHaveCount(0);
  await row.click();
  await expect(
    page.getByTestId("task-conversation-panel").getByTestId("task-thread-title"),
  ).toHaveText(task.title);
  await expect(dot).toHaveCount(0);
});
