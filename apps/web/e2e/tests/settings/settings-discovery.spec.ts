import { test, expect } from "../../fixtures/test-base";
import { openSettingsSearch, SYSTEM_SETUP_TESTID } from "../../helpers/settings-menu";

test.describe("Settings discovery", () => {
  test("filters System Setup, reveals an exact control, and preserves browser history", async ({
    testPage,
  }) => {
    const search = await openSettingsSearch(testPage);
    const page = testPage.getByTestId(SYSTEM_SETUP_TESTID);

    await search.fill("no such setting exists");
    await expect(page.getByText("No matching settings", { exact: true })).toBeVisible();
    await search.press("Escape");
    await expect(search).toHaveValue("");
    await expect(testPage.getByTestId("system-setup-agents")).toBeVisible();

    await search.fill("resource metrics");
    const result = page.getByRole("link").filter({ hasText: /^Resource Metrics/ });
    await expect(result).toBeVisible();
    await expect(result).toContainText("Appearance");
    await expect(testPage.getByTestId("system-setup-agents")).toHaveCount(0);
    await result.click();

    await expect(testPage).toHaveURL(
      /\/settings\/preferences\/appearance#setting-resource-metrics$/,
    );
    const target = testPage.locator('[data-settings-target="setting-resource-metrics"]');
    await expect(target).toHaveAttribute("data-settings-target-highlight", "true");

    await testPage.goBack();
    await expect(testPage).toHaveURL(/\/system-setup$/);
  });
});
