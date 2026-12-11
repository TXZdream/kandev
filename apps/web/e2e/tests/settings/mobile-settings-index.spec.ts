import { test, expect } from "../../fixtures/test-base";

// Below `md` there is no sidebar: System Setup is the settings index, and each
// settings page returns to it through its header rather than a nav drawer.
test.describe("Settings pages on a phone", () => {
  test("offers no nav drawer anywhere in settings", async ({ testPage }) => {
    await testPage.setViewportSize({ width: 390, height: 844 });

    for (const path of ["/settings/preferences/appearance", "/settings/prompts"]) {
      await testPage.goto(path);
      await expect(testPage.getByTestId("settings-scroll-container")).toBeVisible();
      await expect(testPage.getByTestId("app-nav-trigger")).toHaveCount(0);
    }
  });
});
