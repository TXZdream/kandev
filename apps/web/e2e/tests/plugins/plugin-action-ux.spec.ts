import { expect, test } from "../../fixtures/test-base";
import type { Locator } from "@playwright/test";
import { installFixturePlugin, uninstallFixturePlugin } from "../../helpers/plugin-fixture";
import { SessionPage } from "../../pages/session-page";
import { openTaskSession } from "../../helpers/session";
import {
  captureAppStatusBarSettings,
  restoreAppStatusBarSettings,
  setAppStatusBarEnabled,
  type AppStatusBarSettingsBaseline,
} from "../../helpers/app-status-bar-settings";

async function assertGlyphSize(action: Locator, size: number): Promise<void> {
  const svg = action.locator('[data-slot="surface-action-icon"] > svg');
  await expect(svg).toHaveCount(1);
  const box = await svg.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeCloseTo(size, 0);
  expect(box!.height).toBeCloseTo(size, 0);
}

test.describe("Plugin action UX, composer", () => {
  let statusBarBaseline: AppStatusBarSettingsBaseline | undefined;

  test.afterEach(async ({ apiClient }) => {
    await uninstallFixturePlugin(apiClient);
    await restoreAppStatusBarSettings(apiClient, statusBarBaseline);
    statusBarBaseline = undefined;
  });

  test("standard plugin actions share native composer geometry and group spacing", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);
    await installFixturePlugin(testPage);
    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Plugin action composer geometry",
      seedData.agentProfileId,
      {
        description: "/e2e:simple-message",
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
      },
    );

    await testPage.goto(`/t/${task.id}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();
    await session.composerReady();
    const chat = session.activeChat();
    const actions = chat.locator('[data-slot="surface-action"][data-testid^="e2e-"]');
    const attach = chat.getByTestId("chat-attachments-button");
    await expect(actions).toHaveCount(2);
    await expect(attach).toBeVisible();
    await assertGlyphSize(actions.nth(0), 16);

    const [firstBox, secondBox, attachBox, groupGap] = await Promise.all([
      actions.nth(0).boundingBox(),
      actions.nth(1).boundingBox(),
      attach.boundingBox(),
      actions
        .first()
        .evaluate((element) =>
          Number.parseFloat(getComputedStyle(element.parentElement!).columnGap),
        ),
    ]);
    expect(firstBox).not.toBeNull();
    expect(secondBox).not.toBeNull();
    expect(attachBox).not.toBeNull();
    expect(firstBox!.height).toBeCloseTo(attachBox!.height, 1);
    expect(firstBox!.width).toBeCloseTo(firstBox!.height, 1);
    expect(secondBox!.height).toBeCloseTo(firstBox!.height, 1);
    expect(groupGap).toBeCloseTo(2, 1);
  });

  test("returns keyboard focus after workspace, task, and status Actions close modals", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);
    statusBarBaseline = await captureAppStatusBarSettings(apiClient);
    await installFixturePlugin(testPage);
    await setAppStatusBarEnabled(apiClient, true);

    async function verifyReturnFocus(action: Locator, title: string, tabKey = "Tab") {
      await action.focus();
      await expect(action).toBeFocused();
      await testPage.keyboard.press("Enter");

      const dialog = testPage.getByRole("dialog", { name: title });
      await expect(dialog).toBeVisible();
      await expect(testPage.getByTestId("e2e-plugin-focus-modal-content")).toBeFocused();
      await testPage.keyboard.press("Escape");

      await expect(dialog).toHaveCount(0);
      await expect(action).toBeFocused();
      await testPage.keyboard.press(tabKey);
      await expect(action).not.toBeFocused();
      await expect
        .poll(() => testPage.evaluate(() => document.activeElement !== document.body))
        .toBe(true);
    }

    await testPage.goto("/tasks");
    await verifyReturnFocus(
      testPage.getByTestId("e2e-main-topbar-focus-action"),
      "Fixture workspace modal",
    );

    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Plugin modal focus return",
      seedData.agentProfileId,
      {
        description: "/e2e:simple-message",
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
      },
    );
    await openTaskSession(testPage, task.id);
    await verifyReturnFocus(
      testPage.getByTestId("e2e-chat-top-bar-focus-action"),
      "Fixture task modal",
    );

    await verifyReturnFocus(
      testPage.getByTestId("e2e-status-right-focus-action"),
      "Fixture status modal",
      "Shift+Tab",
    );
  });

  test("status: inline Actions fit the 24px bar and keep their ordering identity", async ({
    testPage,
    apiClient,
  }) => {
    statusBarBaseline = await captureAppStatusBarSettings(apiClient);
    await installFixturePlugin(testPage);
    await setAppStatusBarEnabled(apiClient, true);
    await testPage.goto("/tasks");

    const bar = testPage.getByTestId("app-status-bar");
    await expect(bar).toBeVisible();
    const leftId = `plugin:kandev-plugin-e2e:app-status-bar-left:0`;
    const leftContribution = bar.locator(`[data-status-item-id="${leftId}"]`);
    const actions = leftContribution.locator('[data-slot="surface-action"]');
    const group = leftContribution.locator('[data-slot="surface-action-group"]');
    await expect(actions).toHaveCount(2);
    await expect(group).toHaveCount(1);
    const action = leftContribution.getByTestId("e2e-status-bar-action");
    await expect(action).toHaveAttribute("data-surface", "status-bar");
    await expect(action).toHaveAccessibleName("Fixture service status");

    const [barBox, actionBox, glyphBox, groupGap] = await Promise.all([
      bar.boundingBox(),
      action.boundingBox(),
      action.locator('[data-slot="surface-action-icon"]').boundingBox(),
      action.evaluate((element) => getComputedStyle(element.parentElement!).columnGap),
    ]);
    expect(barBox).not.toBeNull();
    expect(actionBox).not.toBeNull();
    expect(glyphBox).not.toBeNull();
    expect(barBox!.height).toBe(24);
    expect(actionBox!.height).toBe(24);
    expect(glyphBox!.width).toBe(12);
    expect(glyphBox!.height).toBe(12);
    await assertGlyphSize(action, 12);
    expect(groupGap).toBe("2px");

    await actions.locator('[data-slot="surface-action-text"]').evaluateAll((elements) => {
      elements.forEach((element) => {
        element.textContent = "A deliberately long status value ".repeat(8);
      });
    });
    const groupLayout = await group.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const actionBounds = Array.from(element.children, (child) => {
        const rect = child.getBoundingClientRect();
        return {
          x: rect.x,
          right: rect.right,
          y: rect.y,
          bottom: rect.bottom,
          height: rect.height,
        };
      });
      return {
        x: bounds.x,
        right: bounds.right,
        y: bounds.y,
        bottom: bounds.bottom,
        maxWidth: style.maxWidth,
        flexWrap: style.flexWrap,
        actionFlexShrink: Array.from(
          element.children,
          (child) => getComputedStyle(child).flexShrink,
        ),
        actionBounds,
      };
    });
    expect(groupLayout.maxWidth).toBe("288px");
    expect(groupLayout.flexWrap).toBe("nowrap");
    expect(groupLayout.actionFlexShrink).toEqual(["1", "1"]);
    for (const box of groupLayout.actionBounds) {
      expect(box.x).toBeGreaterThanOrEqual(groupLayout.x - 1);
      expect(box.right).toBeLessThanOrEqual(groupLayout.right + 1);
      expect(box.y).toBeGreaterThanOrEqual(groupLayout.y - 1);
      expect(box.bottom).toBeLessThanOrEqual(groupLayout.bottom + 1);
      expect(box.height).toBeCloseTo(24, 0);
    }
    await action.click();
    await expect(action).toHaveAttribute("aria-pressed", "true");

    await testPage.reload();
    const reloaded = testPage
      .getByTestId("app-status-bar")
      .locator(`[data-status-item-id="${leftId}"]`);
    await expect(reloaded.getByTestId("e2e-status-bar-action")).toBeVisible();
    await expect(reloaded).toHaveAttribute("data-status-item-id", leftId);
  });
});
