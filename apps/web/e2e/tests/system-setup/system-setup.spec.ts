import { test, expect } from "../../fixtures/test-base";

test.describe("System Setup", () => {
  test("opens from the rail, reaches a settings page one level down, and closes back to the task", async ({
    testPage,
    backend,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      const task = await apiClient.createTask(seedData.workspaceId, "System Setup origin", {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
      });
      await testPage.goto(`/t/${task.id}`);
      await expect(testPage.getByTestId("task-thread")).toBeVisible();

      await testPage.getByTestId("sidebar-system-setup").click();
      await expect(testPage).toHaveURL(/\/system-setup$/);
      await expect(testPage.getByTestId("system-setup-agents")).toBeVisible();
      await expect(testPage.getByTestId("system-setup-connections")).toBeVisible();
      await expect(testPage.getByTestId("settings-section-preferences")).toHaveCount(0);

      await testPage
        .locator('[data-testid="system-setup-row"][data-href="/settings/executors"]')
        .click();
      await expect(testPage).toHaveURL(/\/settings\/executors$/);
      await testPage.getByTestId("settings-close-button").click();
      await expect(testPage).toHaveURL(new RegExp(`/t/${task.id}$`));
    } finally {
      await release();
    }
  });

  test("old /settings opens System Setup", async ({ testPage, backend }) => {
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      await testPage.goto("/settings");
      await expect(testPage).toHaveURL(/\/system-setup$/);
      await expect(testPage.getByTestId("system-setup")).toBeVisible();
    } finally {
      await release();
    }
  });

  test("searches settings and returns to Today with the unsent goal", async ({
    testPage,
    backend,
  }) => {
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      await testPage.goto("/");
      const composer = testPage.getByTestId("today-inbox").locator("form textarea");
      await composer.fill("Unsent goal");

      await testPage.getByTestId("sidebar-system-setup").click();
      await testPage.getByRole("searchbox").fill("Appearance");
      await expect(testPage.getByTestId("settings-search-results")).toBeVisible();
      await expect(testPage.getByTestId("system-setup-agents")).toHaveCount(0);

      await testPage.getByTestId("settings-close-button").click();
      await expect(testPage).toHaveURL(/\/$/);
      await expect(composer).toHaveValue("Unsent goal");
    } finally {
      await release();
    }
  });
});
