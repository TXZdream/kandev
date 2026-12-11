import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

const MIN_TOUCH_TARGET_PX = 44;

test.describe("Today Inbox on a phone", () => {
  test("rows and the composer are touch-sized and nothing overflows", async ({
    testPage,
    backend,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      const task = await apiClient.createTask(seedData.workspaceId, "Mobile today finished task", {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
      });
      await apiClient.updateTaskState(task.id, "COMPLETED");

      await testPage.goto("/");
      const row = testPage.locator(`[data-testid=today-task-row][data-task-id="${task.id}"]`);
      await expect(row).toBeVisible();
      expect((await row.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);

      const send = testPage.getByTestId("today-composer-send");
      expect((await send.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
      await assertNoDocumentHorizontalOverflow(testPage, "Today Inbox on a phone");

      await testPage.getByTestId("today-change-history-link").tap();
      await expect(testPage.getByTestId("change-history")).toBeVisible();
      await assertNoDocumentHorizontalOverflow(testPage, "change history on a phone");
    } finally {
      await release();
    }
  });
});
