import { test, expect } from "../../fixtures/test-base";
import {
  checkAdvancedHandoff,
  checkTouchPicker,
  cleanupAdvancedServers,
  expectContainedPicker,
  seedAdvancedSession,
} from "./new-session-advanced-helpers";

// @covers AC-UI-NEW-SESSION-ADVANCED-001.1/2/3/4, AC-UI-NEW-SESSION-ADVANCED-002.1/2/3/4
test.describe("New session Advanced settings", () => {
  test.setTimeout(120_000);
  test("preserves the handoff profile and explicit blank context", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await checkAdvancedHandoff(testPage, apiClient, seedData, false);
  });
  test.afterEach(async ({ apiClient, seedData }) => {
    await cleanupAdvancedServers(apiClient, seedData.workspaceId);
  });

  test("uses phone sizing and a sheet at a narrow fine-pointer width", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const { session } = await seedAdvancedSession(testPage, apiClient, seedData);
    await testPage.setViewportSize({ width: 767, height: 900 });
    await testPage.getByTestId("mobile-sessions-pill").click();
    await testPage.getByTestId("mobile-launch-session").click();
    const controls = session.newSessionDialogPage;
    await controls.advancedTrigger().click();
    expect((await controls.mcpTrigger().boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await controls.mcpTrigger().click();
    await expect(controls.mcpPicker()).toHaveAttribute("data-slot", "drawer-content");
    await expectContainedPicker(testPage, controls.mcpPicker());
  });

  test.describe("coarse tablet", () => {
    test.use({ hasTouch: true, viewport: { width: 900, height: 1000 } });
    test("keeps selections in a touch sheet", async ({
      testPage,
      apiClient,
      seedData,
    }, testInfo) => {
      const { session, definitions } = await seedAdvancedSession(testPage, apiClient, seedData);
      await testPage.keyboard.press("Control+k");
      const commands = testPage.getByRole("dialog");
      await commands.getByRole("combobox").fill(">New Agent");
      await commands.getByRole("option").filter({ hasText: "New Agent" }).tap();
      await checkTouchPicker(testPage, session, definitions[1].id);
      await session.newSessionDialogPage.mcpTrigger().tap();
      await expectContainedPicker(testPage, session.newSessionDialogPage.mcpPicker());
      await testPage.screenshot({ path: testInfo.outputPath("coarse-tablet-picker.png") });
    });
  });
});
