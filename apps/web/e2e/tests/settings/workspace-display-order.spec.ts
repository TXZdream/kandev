import { test, expect } from "../../fixtures/test-base";

test.describe("Workspace display order", () => {
  test("places the active workspace first on the Workspaces page", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const other = await apiClient.createWorkspace("Non-active Workspace");

    try {
      await testPage.goto("/settings/workspaces");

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
    } finally {
      await apiClient.deleteWorkspace(other.id, other.name);
    }
  });
});
