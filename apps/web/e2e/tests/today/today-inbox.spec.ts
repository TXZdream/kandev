import { test, expect } from "../../fixtures/test-base";

test.describe("Today Inbox", () => {
  test("lists a task finished today and opens the change history", async ({
    testPage,
    backend,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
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
    } finally {
      await release();
    }
  });
});
