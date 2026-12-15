import { test, expect } from "../../fixtures/test-base";
import { KanbanPage } from "../../pages/kanban-page";

test.describe("Today Inbox", () => {
  test("keeps a starter goal in the Assistant while navigating to Board", async ({ testPage }) => {
    await testPage.goto("/");
    const starter = testPage.getByTestId("today-starter").first();
    await expect(starter).toBeVisible();
    const goal = await starter.innerText();
    await starter.click();
    const composer = testPage.getByTestId("today-composer-input");
    await expect(composer).toHaveValue(goal);
    await testPage.getByTestId("today-composer-send").click();
    const assistant = testPage.getByTestId("quick-chat-panel");
    const draft = assistant.getByTestId("task-description-input");
    await expect(draft).toHaveValue(goal);
    await expect(composer).toHaveValue("");
    await new KanbanPage(testPage).openFromSidebar();
    await expect(draft).toHaveValue(goal);
  });

  test("opens a blocked task from Needs you and removes it after it resumes", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const task = await apiClient.seedTask(seedData.workspaceId, "Waiting for access", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      state: "BLOCKED",
    });
    await testPage.goto("/");
    const row = testPage
      .getByTestId("today-needs-you-list")
      .getByTestId("today-task-row")
      .filter({ hasText: "Waiting for access" });
    await expect(row).toContainText("Blocked");
    await row.click();
    await expect(testPage).toHaveURL(new RegExp(task.task_id));
    await apiClient.updateTaskState(task.task_id, "IN_PROGRESS");
    await testPage.getByTestId("task-thread-back").click();
    await expect(testPage.getByTestId("today-group-running")).toContainText("Waiting for access");
    await expect(row).toHaveCount(0);
  });

  test("lists a task finished today and opens the change history", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const task = await apiClient.createTask(seedData.workspaceId, "Today inbox finished task", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      description: "Adds the health endpoint. More detail follows.",
    });
    await apiClient.updateTaskState(task.id, "COMPLETED");

    await testPage.goto("/");
    await expect(testPage.getByTestId("today-inbox")).toBeVisible();
    await expect(testPage.getByTestId("today-composer-input")).toBeVisible();

    const row = testPage.locator(`[data-testid=today-task-row][data-task-id="${task.id}"]`);
    await expect(row).toBeVisible();
    await expect(row).toContainText("Today inbox finished task");
    await expect(row).toContainText("Adds the health endpoint.");

    await testPage.getByTestId("today-change-history-link").click();
    await expect(testPage).toHaveURL(/\/today\/changes$/);
    await expect(testPage.getByTestId("change-history")).toBeVisible();

    await testPage.goBack();
    await row.click();
    await expect(testPage).toHaveURL(new RegExp(task.id));
  });
});
