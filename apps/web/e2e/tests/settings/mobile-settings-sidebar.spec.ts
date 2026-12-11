import { test, expect } from "../../fixtures/test-base";

test.describe("Mobile settings navigation", () => {
  test("opens System Setup from /settings without the desktop sidebar", async ({ testPage }) => {
    await testPage.goto("/settings");

    await expect(testPage).toHaveURL(/\/system-setup$/);
    await expect(testPage.getByRole("link", { name: /Appearance/ })).toBeVisible();
    await expect(testPage.getByText("[active]")).toHaveCount(0);
    await expect(testPage.getByTestId("app-sidebar")).toBeHidden();
    await expect(testPage.getByTestId("settings-mobile-menu-button")).toHaveCount(0);
    await expect(testPage.getByTestId("settings-mobile-menu")).toHaveCount(0);
  });

  test("shows the workspace breadcrumb and orders secrets after automations", async ({
    testPage,
    seedData,
  }) => {
    await testPage.setViewportSize({ width: 390, height: 844 });
    await testPage.goto(`/settings/workspaces/${seedData.workspaceId}/secrets`);

    await expect(testPage.getByRole("navigation", { name: "Breadcrumb" })).toContainText(
      "E2E Workspace",
    );

    // The tab strip is the only workspace-level navigation: Settings renders
    // no nav sheet, and System Setup lists only the Workspaces page.
    const hrefs = await testPage
      .getByTestId("workspace-settings-tabs")
      .locator("a")
      .evaluateAll((links) =>
        links
          .map((link) => link.getAttribute("href"))
          .filter((href): href is string => Boolean(href)),
      );

    const automationsIndex = hrefs.indexOf(
      `/settings/workspaces/${seedData.workspaceId}/automations`,
    );
    const secretsIndex = hrefs.indexOf(`/settings/workspaces/${seedData.workspaceId}/secrets`);
    expect(automationsIndex).toBeGreaterThanOrEqual(0);
    expect(secretsIndex).toBeGreaterThan(automationsIndex);
  });
});
