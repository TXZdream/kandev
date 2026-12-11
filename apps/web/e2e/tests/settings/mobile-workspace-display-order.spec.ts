import { test, expect } from "../../fixtures/test-base";
import { openSettingsPageFromSystemSetup } from "../../helpers/settings-menu";

test.describe("Mobile workspace display order", () => {
  test("places the active workspace first on the phone Workspaces page", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const other = await apiClient.createWorkspace("Mobile Non-active Workspace");

    try {
      await testPage.setViewportSize({ width: 390, height: 844 });
      await openSettingsPageFromSystemSetup(testPage, "/settings/workspaces");

      const { workspaces } = await apiClient.listWorkspaces();
      const expectedWorkspaceIds = [
        seedData.workspaceId,
        ...workspaces
          .filter((workspace) => workspace.id !== seedData.workspaceId)
          .map((workspace) => workspace.id),
      ];
      const cards = testPage.getByTestId("workspace-list-item");
      await expect(cards).toHaveCount(expectedWorkspaceIds.length);
      const cardHrefs = await cards
        .locator('[data-testid="workspace-overview-link"]')
        .evaluateAll((links) =>
          links.map(
            (link) => new URL(link.getAttribute("href") ?? "", "http://kandev.test").pathname,
          ),
        );
      expect(cardHrefs).toEqual(expectedWorkspaceIds.map((id) => `/settings/workspaces/${id}`));
      await expect(cards.first()).toContainText("Active");

      const documentWidth = await testPage.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      expect(documentWidth.scrollWidth).toBeLessThanOrEqual(documentWidth.clientWidth);
    } finally {
      await apiClient.deleteWorkspace(other.id, other.name);
    }
  });
});
