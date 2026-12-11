import { type Locator, type Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test-base";

async function openConfigChatFromSettings(page: Page): Promise<Locator> {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/settings/agents");
  await page.waitForLoadState("networkidle");
  expect(pageErrors, "settings page should render without client errors").toEqual([]);
  await page.getByTestId("settings-assistant-button").click();
  const dialog = page.getByRole("dialog", { name: "Assistant" });
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  return dialog;
}

async function startConfigChat(dialog: Locator, prompt: string) {
  const setup = dialog.getByTestId("quick-chat-setup");
  await expect(setup).toBeVisible({ timeout: 10_000 });
  await expect(setup.getByRole("switch", { name: "Configuration chat" })).toBeChecked();
  await dialog.getByTestId("task-description-input").fill(prompt);
  await expect(dialog.getByTestId("quick-chat-send")).toBeEnabled({ timeout: 10_000 });
  await dialog.getByTestId("quick-chat-send").click();
  await expect(setup).not.toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByTestId("chat-input-editor")).toBeVisible({ timeout: 15_000 });
}

async function sendMessage(dialog: Locator, text: string) {
  const editor = dialog.getByTestId("chat-input-editor");
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await expect(editor).toHaveAttribute("contenteditable", "true", { timeout: 30_000 });
  await editor.fill(text);
  await editor.press(`${modifier}+Enter`);
}

test.describe("Configuration Chat", () => {
  test.afterEach(async ({ backend }, testInfo) => {
    if (testInfo.status === testInfo.expectedStatus) return;
    await testInfo.attach("config-chat-backend.log", {
      path: backend.logPath,
      contentType: "text/plain",
    });
  });
  test.beforeEach(async ({ apiClient, seedData }) => {
    // A saved terminal from another spec keeps Quick Chat open after this
    // test deletes its last configuration chat. Own an empty terminal fixture.
    const response = await apiClient.rawRequest(
      "GET",
      `/api/v1/quick-terminal-tabs?workspace_id=${encodeURIComponent(seedData.workspaceId)}`,
    );
    expect(response.ok).toBe(true);
    const { tabs } = (await response.json()) as { tabs: { tabId: string }[] | null };
    for (const tab of tabs ?? []) {
      const deleted = await apiClient.rawRequest(
        "DELETE",
        `/api/v1/quick-terminal-tabs/${encodeURIComponent(tab.tabId)}`,
      );
      expect(deleted.ok).toBe(true);
    }
    await apiClient.updateWorkspace(seedData.workspaceId, {
      default_config_agent_profile_id: seedData.agentProfileId,
    });
  });

  test("deletes a configuration chat and returns to setup", async ({ testPage }) => {
    const restoredDialog = await openConfigChatFromSettings(testPage);
    await startConfigChat(restoredDialog, "/e2e:simple-message");
    await expect(
      restoredDialog.getByText("simple mock response for e2e testing", { exact: false }),
    ).toBeVisible({ timeout: 30_000 });

    await expect(restoredDialog.getByTestId("quick-chat-tab")).toHaveCount(1);
    await restoredDialog
      .getByTestId("quick-chat-tab")
      .getByRole("button", { name: /^Close / })
      .click();
    const deleteDialog = testPage.getByRole("alertdialog");
    await expect(deleteDialog).toContainText("Delete assistant conversation?");
    const deleteResponse = testPage.waitForResponse(
      (response) => response.request().method() === "DELETE" && response.ok(),
    );
    await deleteDialog.getByRole("button", { name: "Delete" }).click();
    await deleteResponse;
    await expect(restoredDialog).not.toBeVisible();

    await testPage.reload();
    await testPage.waitForLoadState("networkidle");
    await testPage.getByTestId("settings-assistant-button").click();
    await expect(restoredDialog.getByTestId("quick-chat-setup")).toBeVisible({ timeout: 10_000 });
  });

  test("opens the same typed setup from the command palette", async ({ testPage }) => {
    await testPage.goto("/board");
    await expect(testPage.getByTestId("kanban-board")).toBeVisible({ timeout: 15_000 });
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await testPage.keyboard.press(`${modifier}+k`);
    const palette = testPage.getByRole("dialog", { name: "Command Palette" });
    await expect(palette).toBeVisible({ timeout: 5_000 });
    await palette.locator("input").fill("Configuration Chat");
    await palette.getByText("Configuration Chat", { exact: true }).click();

    const dialog = testPage.getByRole("dialog", { name: "Assistant" });
    const setup = dialog.getByTestId("quick-chat-setup");
    await expect(setup).toBeVisible({ timeout: 10_000 });
    await expect(setup.getByRole("switch", { name: "Configuration chat" })).toBeChecked();
  });

  test("keeps conversation context visible around an inline clarification", async ({
    testPage,
  }) => {
    const dialog = await openConfigChatFromSettings(testPage);
    await startConfigChat(dialog, 'e2e:message("context before clarification")');
    const messageList = dialog.locator(".chat-message-list");
    await expect(
      messageList.getByText("context before clarification", { exact: true }),
    ).toBeVisible({
      timeout: 30_000,
    });

    await sendMessage(dialog, "/ask-single");
    const clarification = dialog.getByTestId("clarification-overlay-container");
    await expect(clarification).toContainText("Which database", { timeout: 30_000 });
    const historyBox = await messageList.boundingBox();
    expect(historyBox).not.toBeNull();
    expect(historyBox!.height).toBeGreaterThan(40);
    await expect(
      messageList.getByText("context before clarification", { exact: true }),
    ).toBeVisible();

    await dialog.getByRole("button", { name: "Collapse clarification" }).click();
    await expect(clarification.getByText("Which database", { exact: false })).not.toBeVisible();
    await dialog.getByRole("button", { name: "Expand clarification" }).click();
    await expect(clarification.getByText("Which database", { exact: false })).toBeVisible();
    await clarification.getByText("PostgreSQL", { exact: true }).click();
    await clarification.getByRole("button", { name: "Send answer" }).click();
    await expect(clarification).not.toBeVisible({ timeout: 30_000 });
  });
});
