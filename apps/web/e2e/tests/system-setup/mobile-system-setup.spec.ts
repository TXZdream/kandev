import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

test.describe("System Setup on a phone", () => {
  test("rows are touch-sized and nothing overflows", async ({ testPage, backend }) => {
    const release = await backend.useEnv({ KANDEV_FEATURES_TODAY_INBOX: "true" });
    try {
      await testPage.goto("/system-setup");
      const row = testPage.getByTestId("system-setup-row").first();
      await expect(row).toBeVisible();
      expect((await row.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await assertNoDocumentHorizontalOverflow(testPage, "System Setup on a phone");
    } finally {
      await release();
    }
  });
});
