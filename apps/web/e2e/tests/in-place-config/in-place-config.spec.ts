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
});
