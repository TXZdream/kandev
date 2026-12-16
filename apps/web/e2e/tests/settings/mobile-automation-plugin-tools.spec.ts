import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";
import { openAutomationTools } from "../../helpers/automation-mcp";
import {
  configureFixturePlugin,
  saveFixtureSettings,
  PLUGIN_ID,
  uninstallFixturePlugin,
} from "../../helpers/plugin-fixture";

test.describe("Mobile automation plugin tools", () => {
  test.afterEach(async ({ apiClient }) => {
    await uninstallFixturePlugin(apiClient);
  });

  test("selects, saves, reviews, and clears tools with 44-pixel rows", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);
    await configureFixturePlugin(testPage);
    const automation = await apiClient.seedAutomation({
      workspaceId: seedData.workspaceId,
      name: "Mobile plugin tools",
      repositoryMode: "none",
    });
    await testPage.goto(
      `/settings/workspaces/${seedData.workspaceId}/automations/${automation.id}`,
    );
    await expect(testPage.getByTestId("automation-editor")).toBeVisible({ timeout: 15_000 });
    await openAutomationTools(testPage, true);

    const readRow = testPage.getByTestId(`plugin-tool-${PLUGIN_ID}-list_findings`);
    const writeRow = testPage.getByTestId(`plugin-tool-${PLUGIN_ID}-complete_report`);
    await expect(readRow).toBeVisible();
    for (const row of [readRow, writeRow]) {
      const box = await row.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await assertNoDocumentHorizontalOverflow(testPage, "mobile automation plugin tools");

    await readRow.tap();
    await writeRow.tap();
    await saveFixtureSettings(testPage);
    await testPage.reload();
    await openAutomationTools(testPage, true);
    await expect(
      testPage.getByTestId(`plugin-tool-${PLUGIN_ID}-list_findings`).getByRole("checkbox"),
    ).toBeChecked({ timeout: 15_000 });
    await expect(
      testPage.getByTestId(`plugin-tool-${PLUGIN_ID}-complete_report`).getByRole("checkbox"),
    ).toBeChecked();

    await testPage.getByTestId(`plugin-tools-clear-${PLUGIN_ID}`).tap();
    await saveFixtureSettings(testPage);
    await testPage.reload();
    await openAutomationTools(testPage, true);
    await expect(
      testPage.getByTestId(`plugin-tool-${PLUGIN_ID}-list_findings`).getByRole("checkbox"),
    ).not.toBeChecked({ timeout: 15_000 });
    await expect(
      testPage.getByTestId(`plugin-tool-${PLUGIN_ID}-complete_report`).getByRole("checkbox"),
    ).not.toBeChecked();
    await assertNoDocumentHorizontalOverflow(testPage, "mobile automation plugin tools cleared");
  });
});
