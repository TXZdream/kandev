import { expect } from "@playwright/test";
import { test } from "../../fixtures/test-base";
import type { ApiClient } from "../../helpers/api-client";

async function setTodoListPanelPreference(apiClient: ApiClient, enabled: boolean): Promise<void> {
  const response = await apiClient.rawRequest("PATCH", "/api/v1/user/settings", {
    show_todo_list_panel: enabled,
  });
  expect(response.ok).toBe(true);
}

async function setOnlyPinWhenNotEmptyPreference(
  apiClient: ApiClient,
  enabled: boolean,
): Promise<void> {
  const response = await apiClient.rawRequest("PATCH", "/api/v1/user/settings", {
    show_todo_list_panel_only_when_not_empty: enabled,
  });
  expect(response.ok).toBe(true);
}

test.describe("Todo list panel preference", () => {
  let baseline: boolean;
  let baselineOnlyWhenNotEmpty: boolean;

  test.beforeEach(async ({ apiClient }) => {
    const settings = await apiClient.getUserSettings();
    baseline = Boolean(settings.settings.show_todo_list_panel);
    baselineOnlyWhenNotEmpty = Boolean(settings.settings.show_todo_list_panel_only_when_not_empty);
    if (baseline) await setTodoListPanelPreference(apiClient, false);
    if (baselineOnlyWhenNotEmpty) await setOnlyPinWhenNotEmptyPreference(apiClient, false);
  });

  test.afterEach(async ({ apiClient }) => {
    await setTodoListPanelPreference(apiClient, baseline);
    await setOnlyPinWhenNotEmptyPreference(apiClient, baselineOnlyWhenNotEmpty);
  });

  test("inhibits the only-pin-when-not-empty sub-option while the main preference is off, preserving its value", async ({
    testPage,
    apiClient,
  }) => {
    test.setTimeout(120_000);
    const subSwitch = () =>
      testPage.getByRole("switch", { name: "Only pin when todo list is not empty" });

    await testPage.goto("/settings/general/task-actions");
    await testPage.getByRole("tab", { name: "Conversation", exact: true }).click();
    const toggle = testPage.getByRole("switch", { name: "Show agent todo list panel" });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(subSwitch()).toHaveCount(0);

    // Enabling the main preference reveals the sub-option.
    await toggle.click();
    await expect(subSwitch()).toBeVisible();
    await subSwitch().click();
    await expect(subSwitch()).toHaveAttribute("aria-checked", "true");
    let floatingSave = testPage.getByTestId("settings-floating-save");
    await floatingSave.getByRole("button", { name: "Save changes" }).click();
    await expect(floatingSave).not.toBeVisible();

    let settings = await apiClient.getUserSettings();
    expect(settings.settings.show_todo_list_panel_only_when_not_empty).toBe(true);

    // Disabling the main preference inhibits (hides, never disables) the
    // sub-option, but its saved value survives the save.
    await toggle.click();
    await expect(subSwitch()).toHaveCount(0);
    floatingSave = testPage.getByTestId("settings-floating-save");
    await floatingSave.getByRole("button", { name: "Save changes" }).click();
    await expect(floatingSave).not.toBeVisible();

    settings = await apiClient.getUserSettings();
    expect(settings.settings.show_todo_list_panel).toBe(false);
    expect(settings.settings.show_todo_list_panel_only_when_not_empty).toBe(true);

    // Reload: main preference off, sub-option still hidden but preserved.
    await testPage.reload();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(subSwitch()).toHaveCount(0);

    // Re-enabling the main preference restores the sub-option checked.
    await toggle.click();
    await expect(subSwitch()).toHaveAttribute("aria-checked", "true");
  });
});
