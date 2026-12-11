import { test, expect } from "../../fixtures/test-base";

test.describe("Task Thread", () => {
  test("opens a task as one column, ignores legacy layout params, and opens panels in a sheet", async ({
    testPage,
    backend,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      const task = await apiClient.createTask(seedData.workspaceId, "Task thread check", {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
      });

      await testPage.goto(`/t/${task.id}?layout=plan&mode=agent&simple=1`);
      const thread = testPage.getByTestId("task-thread");
      await expect(thread).toBeVisible();
      await expect(testPage.getByTestId("task-thread-title")).toHaveText("Task thread check");
      await expect(testPage.getByTestId("task-thread-outcome")).toBeVisible();
      await expect(testPage.getByTestId("task-thread-stage")).toBeVisible();
      await expect(testPage.locator(".dv-dockview")).toHaveCount(0);
      await expect(testPage.locator(".monaco-editor")).toHaveCount(0);

      await testPage.getByTestId("task-thread-panels").click();
      await testPage.getByTestId("task-thread-panel-plan").click();
      await expect(testPage.getByTestId("task-thread-panel-sheet")).toBeVisible();
      await testPage.keyboard.press("Escape");
      await expect(testPage.getByTestId("task-thread-panel-sheet")).toHaveCount(0);

      await testPage.getByTestId("task-thread-back").click();
      await expect(testPage.getByTestId("today-inbox")).toBeVisible();
    } finally {
      await release();
    }
  });
});
