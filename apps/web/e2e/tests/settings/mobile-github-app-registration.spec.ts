import { test, expect } from "../../fixtures/test-base";
import { GitHubAuthSettingsPage } from "../../pages/github-auth-settings-page";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";
import type { Locator } from "@playwright/test";

async function expectTouchTarget(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
}

test.describe("Mobile workspace GitHub App onboarding", () => {
  test.beforeEach(async ({ apiClient }) => {
    await apiClient.mockGitHubReset();
  });

  test("handles installation and personal identity callback states on mobile", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await apiClient.mockGitHubSetAppRegistration({
      id: "registration-mobile",
      display_name: "Mobile App",
      app_id: 701,
    });
    await apiClient.mockGitHubSetWorkspaceConnection(seedData.workspaceId, {
      source: "github_app_installation",
      status: "active",
      app_registration_id: "registration-mobile",
      installation_id: 71,
      installation_account_login: "mobile-org",
      installation_account_type: "Organization",
      capabilities: { repository_read: true },
    });

    const settings = new GitHubAuthSettingsPage(testPage);
    await settings.goto(
      seedData.workspaceId,
      `?github_result=app_connected&workspace_id=${encodeURIComponent(seedData.workspaceId)}`,
    );
    await expect(testPage.getByTestId("github-callback-notice")).toContainText(
      "GitHub App connected",
    );
    const personal = settings.personalIdentity();
    const connect = personal.getByRole("button", { name: "Connect identity" });
    await expectTouchTarget(connect);

    let personalStartBody: Record<string, unknown> | undefined;
    await testPage.route("**/api/v1/github/personal-connection/start", async (route) => {
      personalStartBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ url: "https://github.com/login/oauth/authorize?mock=mobile" }),
      });
    });
    await testPage.route("https://github.com/login/oauth/authorize?mock=mobile", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<main><h1>Authorize personal identity</h1></main>",
      }),
    );
    await connect.click();
    await expect(
      testPage.getByRole("heading", { name: "Authorize personal identity" }),
    ).toBeVisible();
    expect(personalStartBody).toEqual({ workspace_id: seedData.workspaceId });

    await apiClient.mockGitHubSetPersonalConnection(seedData.workspaceId, {
      login: "mobile-personal-user",
      status: "active",
      github_user_id: 72,
      access_expires_at: "2030-01-01T00:00:00Z",
    });
    await settings.goto(
      seedData.workspaceId,
      `?github_result=personal_connected&workspace_id=${encodeURIComponent(seedData.workspaceId)}`,
    );
    await expect(testPage.getByTestId("github-callback-notice")).toContainText(
      "GitHub identity connected",
    );
    await expect(
      settings.personalIdentity().getByText("mobile-personal-user", { exact: true }),
    ).toBeVisible();
    await assertNoDocumentHorizontalOverflow(testPage, "mobile GitHub callback state");
  });
});
