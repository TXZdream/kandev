import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

test.describe("In-place configuration on a phone", () => {
  test("edits stages in a bottom sheet with touch-sized controls", async ({
    testPage,
    backend,
  }) => {
    test.setTimeout(90_000);
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      await testPage.goto("/board");
      const entry = testPage.getByTestId("column-edit-stages");
      await expect(entry).toBeVisible();
      expect((await entry.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await entry.tap();
      const overlay = testPage.getByTestId("workflow-stages-overlay");
      await expect(overlay).toHaveAttribute("data-side", "bottom");
      await overlay.getByTestId("workflow-stages-name").fill("QA review");
      const apply = overlay.getByTestId("workflow-stages-apply");
      expect((await apply.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await apply.tap();
      const receipt = overlay.getByTestId("change-receipt");
      await expect(receipt).toHaveAttribute("data-status", "applied");
      await receipt.getByRole("button").tap();
      await expect(receipt).toHaveAttribute("data-status", "undone");
      await assertNoDocumentHorizontalOverflow(testPage, "Stage overlay on a phone");
    } finally {
      await release();
    }
  });
});
