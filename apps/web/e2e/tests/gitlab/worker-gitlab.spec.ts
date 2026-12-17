import { test, expect } from "../../fixtures/test-base";
import { GitLabSettingsPage } from "../../pages/gitlab-settings-page";

test("worker mode keeps private GitLab credentials off the form", async ({
  testPage,
  seedData,
}) => {
  const settings = new GitLabSettingsPage(testPage);
  await settings.goto(seedData.workspaceId);
  await testPage.getByTestId("gitlab-method").click();
  await testPage.getByRole("option", { name: "Registered worker" }).click();
  await expect(settings.tokenInput).toHaveCount(0);
  await expect(testPage.getByTestId("gitlab-worker-policy")).toBeVisible();
  await expect(testPage.getByTestId("gitlab-worker-test")).toBeDisabled();
});
