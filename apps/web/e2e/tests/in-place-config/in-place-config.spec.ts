import { test, expect } from "../../fixtures/test-base";

test.describe("In-place configuration", () => {
  test("adds a stage from the board column header and undoes it from the receipt", async ({
    testPage,
    backend,
  }) => {
    test.setTimeout(90_000);
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      await testPage.goto("/board");
      await testPage.getByTestId("column-edit-stages").first().click();
      const overlay = testPage.getByTestId("workflow-stages-overlay");
      await expect(overlay).toBeVisible();
      const stages = overlay.getByTestId("workflow-stages-list").locator("li");
      const before = await stages.count();
      await expect(overlay.getByTestId("in-place-scope")).toBeVisible();

      await overlay.getByTestId("workflow-stages-name").fill("QA review");
      await overlay.getByTestId("workflow-stages-apply").click();
      await expect(stages).toHaveCount(before + 1);
      const receipt = overlay.getByTestId("change-receipt");
      await expect(receipt).toHaveAttribute("data-status", "applied");

      await receipt.getByRole("button").click();
      await expect(receipt).toHaveAttribute("data-status", "undone");
      await expect(stages).toHaveCount(before);

      await testPage.getByTestId("workflow-stages-overlay-close").click();
      await expect(overlay).toHaveCount(0);
      await expect(testPage).toHaveURL(/\/board/);
    } finally {
      await release();
    }
  });

  test("renames a stage and rewrites its instructions, then undoes the edit", async ({
    testPage,
    backend,
  }) => {
    test.setTimeout(90_000);
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      await testPage.goto("/board");
      await testPage.getByTestId("column-edit-stages").first().click();
      const overlay = testPage.getByTestId("workflow-stages-overlay");
      await overlay.getByTestId("workflow-stages-name").fill("Draft stage");
      await overlay.getByTestId("workflow-stages-apply").click();
      const row = overlay.getByTestId("workflow-stage-row").filter({ hasText: "Draft stage" });
      await row.click();

      const editor = overlay.getByTestId("stage-editor");
      await expect(editor.getByTestId("stage-editor-prompt")).toBeEnabled();
      await editor.getByTestId("stage-editor-name").fill("QA review");
      await editor.getByTestId("stage-editor-prompt").fill("Check the tests.");
      await editor.getByTestId("stage-editor-apply").click();
      await expect(
        overlay.getByTestId("workflow-stage-row").filter({ hasText: "QA review" }),
      ).toBeVisible();

      const receipts = overlay.getByTestId("change-receipt");
      await expect(receipts).toHaveCount(2);
      await receipts.nth(1).getByRole("button").click();
      await expect(receipts.nth(1)).toHaveAttribute("data-status", "undone");
      await expect(row).toBeVisible();
    } finally {
      await release();
    }
  });

  test("edits stages from the task header without losing unsent composer text", async ({
    testPage,
    backend,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      const task = await apiClient.createTask(seedData.workspaceId, "Stage chip origin", {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
      });
      await testPage.goto(`/t/${task.id}`);
      const editor = testPage.getByTestId("chat-input-editor");
      await editor.fill("Unsent note");

      await testPage.getByTestId("task-thread-edit-stages").click();
      const overlay = testPage.getByTestId("workflow-stages-overlay");
      await expect(overlay.getByTestId("workflow-stage-row").first()).toBeVisible();
      await testPage.getByTestId("workflow-stages-overlay-close").click();

      await expect(testPage).toHaveURL(new RegExp(`/t/${task.id}$`));
      await expect(editor).toContainText("Unsent note");
    } finally {
      await release();
    }
  });
});
