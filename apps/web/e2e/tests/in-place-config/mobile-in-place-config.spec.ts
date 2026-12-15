import type { Locator } from "@playwright/test";
import { waitForFiniteAnimations } from "../../helpers/animations";
import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

async function expectTouchSize(action: Locator) {
  await expect(action).toBeVisible();
  const box = await action.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
}

test.describe("In-place configuration on a phone", () => {
  test("edits stages in a bottom sheet with touch-sized controls", async ({ testPage }) => {
    test.setTimeout(90_000);
    await testPage.goto("/board");
    const entry = testPage.getByTestId("column-edit-stages");
    await expectTouchSize(entry);
    await entry.tap();
    const overlay = testPage.getByTestId("workflow-stages-overlay");
    await expect(overlay).toHaveAttribute("data-side", "bottom");
    await overlay.getByTestId("workflow-stages-name").fill("QA review");
    const apply = overlay.getByTestId("workflow-stages-apply");
    await waitForFiniteAnimations(overlay);
    await expectTouchSize(apply);
    await apply.tap();
    const receipt = overlay.getByTestId("change-receipt");
    await expect(receipt).toHaveAttribute("data-status", "applied");
    await waitForFiniteAnimations(overlay);
    const undo = receipt.getByRole("button");
    await expectTouchSize(undo);
    await undo.tap();
    await expect(receipt).toHaveAttribute("data-status", "undone");
    await assertNoDocumentHorizontalOverflow(testPage, "Stage overlay on a phone");
  });
});
