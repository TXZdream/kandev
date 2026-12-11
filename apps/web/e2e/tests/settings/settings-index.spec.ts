import { test, expect } from "../../fixtures/test-base";

// Bare `/settings` is no longer a page: it hands off to System Setup, which
// indexes every settings page.
test.describe("Settings index", () => {
  test("opens System Setup without leaving /settings in history", async ({ testPage }) => {
    await testPage.goto("/settings/prompts");
    await expect(testPage.getByTestId("settings-scroll-container")).toBeVisible();

    await testPage.goto("/settings");
    await expect(testPage).toHaveURL(/\/system-setup$/);

    // A `push` here would send Back to /settings, which would redirect forward
    // again and trap the user.
    await testPage.goBack();
    await expect(testPage).toHaveURL(/\/settings\/prompts$/);
  });

  test("redirects the /settings/general prefix to the Appearance page", async ({ testPage }) => {
    await testPage.goto("/settings/general");

    await expect(testPage).toHaveURL(/\/settings\/preferences\/appearance$/);
  });
});
