import { test, expect } from "../../fixtures/test-base";
import {
  assertNoDocumentHorizontalOverflow,
  assertThreadWithoutWorkbench,
} from "../../helpers/layout-assertions";

const MIN_TOUCH_TARGET_PX = 44;

test.describe("Task Thread on a phone", () => {
  test("header controls are touch-sized, panels open as a bottom sheet, nothing overflows", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const task = await apiClient.createTask(seedData.workspaceId, "Mobile task thread", {
      description: "## Scope\n\n- **Build**\n\n```\n" + "x".repeat(200) + "\n```",
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });
    await testPage.goto(`/t/${task.id}`);
    await expect(testPage.getByTestId("task-thread")).toBeVisible();
    await assertThreadWithoutWorkbench(testPage.getByTestId("task-thread"));
    for (const id of ["task-thread-back", "task-thread-panels"]) {
      const box = await testPage.getByTestId(id).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
    }
    await assertNoDocumentHorizontalOverflow(testPage, "Task Thread on a phone");

    await testPage.getByTestId("task-thread-view-toggle").tap();
    await expect(testPage.getByRole("heading", { name: "Scope" })).toBeVisible();
    await assertNoDocumentHorizontalOverflow(testPage, "Task description");
    await testPage.getByTestId("task-thread-view-toggle").tap();
    await testPage.getByTestId("task-thread-panels").tap();
    await testPage.getByTestId("task-thread-panel-plan").tap();
    const sheet = testPage.getByTestId("task-thread-panel-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("data-side", "bottom");
    await assertNoDocumentHorizontalOverflow(testPage, "Task Thread panel sheet on a phone");
  });
});
