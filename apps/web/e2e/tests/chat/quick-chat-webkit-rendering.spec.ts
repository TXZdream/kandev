import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../../fixtures/test-base";
import { openQuickChatSetup } from "./quick-chat-helpers";

async function prepareDesktopPage(testPage: Page) {
  await testPage.setViewportSize({ width: 1200, height: 901 });
  await testPage.goto("/board");
  await testPage.waitForLoadState("networkidle");
}

async function readPanelGeometry(panel: Locator) {
  return panel.evaluate((element) => {
    const chain: Element[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) chain.push(node);
    const box = element.getBoundingClientRect();
    return {
      transformFree: chain.every((node) => {
        const style = getComputedStyle(node);
        return style.transform === "none" && style.translate === "none";
      }),
      x: box.x,
      width: box.width,
    };
  });
}

test.describe("Quick Chat WebKit rendering", () => {
  // @covers AC-UI-QUICK-CHAT-ELEVATION-001.8
  test("keeps the docked panel transform-free and pixel-aligned for chat and terminal", async ({
    testPage,
    apiClient,
  }) => {
    test.setTimeout(90_000);
    await apiClient.saveUserSettings({ sidebar_fast_actions_enabled: true });
    await prepareDesktopPage(testPage);
    await testPage.locator("html").evaluate((root) => {
      root.setAttribute("data-rendering-engine", "webkit");
    });

    const dialog = await openQuickChatSetup(testPage, false);
    const panel = testPage.getByTestId("assistant-panel");
    const initial = await readPanelGeometry(panel);
    expect(initial.transformFree).toBe(true);
    expect(Number.isInteger(initial.x)).toBe(true);

    await dialog.getByTestId("quick-chat-add-menu-trigger").click();
    await testPage.getByTestId("quick-chat-new-terminal").click();
    await expect(dialog.getByTestId("quick-terminal-terminal")).toBeVisible({ timeout: 15_000 });
    const terminal = await readPanelGeometry(panel);
    expect(terminal).toEqual(initial);

    await testPage.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
  });
});
