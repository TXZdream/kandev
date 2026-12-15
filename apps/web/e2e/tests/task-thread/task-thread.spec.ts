import { test, expect } from "../../fixtures/test-base";
import { assertThreadWithoutWorkbench } from "../../helpers/layout-assertions";
import { closeTaskPanel, openTaskPanel } from "../../helpers/task-panels";

test.describe("Task Thread", () => {
  test("opens a task as one column, ignores legacy layout params, and docks panels beside it", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const task = await apiClient.createTask(seedData.workspaceId, "Task thread check", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });

    await testPage.goto(`/t/${task.id}?mode=agent&simple=1&layout=workbench&panel=files`);
    const thread = testPage.getByTestId("task-thread");
    await expect(thread).toBeVisible();
    await expect(testPage.getByTestId("task-thread-title")).toHaveText("Task thread check");
    const outcome = thread.getByTestId("task-thread-outcome");
    await expect(outcome).toHaveText(/\S/);
    await expect(outcome.locator('svg[aria-hidden="true"]')).toBeVisible();
    await expect(testPage.getByTestId("task-thread-stage")).toBeVisible();

    await assertThreadWithoutWorkbench(thread);
    await openTaskPanel(testPage, "plan");
    // The panel docks beside the thread, so the conversation stays usable.
    await thread.locator(".tiptap.ProseMirror").click();
    await closeTaskPanel(testPage);

    await testPage.getByTestId("task-thread-back").click();
    await expect(testPage.getByTestId("today-inbox")).toBeVisible();
  });
});
