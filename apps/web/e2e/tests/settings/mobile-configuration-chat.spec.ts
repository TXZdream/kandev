import { test, expect } from "../../fixtures/test-base";

test.describe("Configuration Chat on mobile", () => {
  test("opens the assistant full-screen from the Settings header and closes back", async ({
    testPage,
  }) => {
    await testPage.goto("/settings/agents");
    const launcher = testPage.getByTestId("settings-assistant-button");
    await expect(launcher).toBeVisible();
    await launcher.tap();

    const dialog = testPage.getByRole("dialog", { name: "Assistant" });
    await expect(dialog.getByTestId("quick-chat-setup")).toBeVisible({ timeout: 10_000 });
    await expect(dialog.getByTestId("quick-chat-setup").getByRole("status")).toHaveText(
      "Configuration chat",
    );
    const viewport = testPage.viewportSize()!;
    const panelBox = (await testPage.getByTestId("assistant-panel").boundingBox())!;
    expect(panelBox.x).toBe(0);
    expect(panelBox.width).toBe(viewport.width);
    expect(await testPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );

    await dialog.getByTestId("quick-chat-close").tap();
    await expect(dialog).not.toBeVisible();
    await expect(launcher).toBeFocused();
  });

  test("starts a configuration conversation and answers a clarification", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await apiClient.updateWorkspace(seedData.workspaceId, {
      default_config_agent_profile_id: seedData.agentProfileId,
    });
    await testPage.goto("/settings/agents");
    await testPage.getByTestId("settings-assistant-button").tap();

    const dialog = testPage.getByRole("dialog", { name: "Assistant" });
    await expect(dialog.getByTestId("quick-chat-setup")).toBeVisible({ timeout: 10_000 });
    const viewport = testPage.viewportSize()!;
    await dialog.getByTestId("task-description-input").fill("/ask-single");
    await expect(dialog.getByTestId("quick-chat-send")).toBeEnabled({ timeout: 10_000 });
    await dialog.getByTestId("quick-chat-send").tap();
    await expect(dialog.getByTestId("config-chat-session-bar")).toBeVisible({ timeout: 15_000 });

    const clarification = dialog.getByTestId("clarification-overlay-container");
    await expect(clarification).toContainText("Which database", { timeout: 30_000 });
    const collapse = dialog.getByRole("button", { name: "Collapse clarification" });
    await expect(collapse).toBeVisible();
    await collapse.tap();
    await expect(dialog.getByRole("button", { name: "Expand clarification" })).toBeVisible();
    await dialog.getByRole("button", { name: "Expand clarification" }).tap();

    const answer = clarification.getByText("PostgreSQL", { exact: true });
    await expect(answer).toBeVisible();
    const answerBox = await answer.boundingBox();
    expect(answerBox).not.toBeNull();
    expect(answerBox!.x + answerBox!.width).toBeLessThanOrEqual(viewport.width);
    await answer.tap();
    await clarification.getByRole("button", { name: "Send answer" }).tap();
    await expect(clarification).not.toBeVisible({ timeout: 30_000 });
  });
});
