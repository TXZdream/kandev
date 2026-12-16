import { type Locator, type Page } from "@playwright/test";
import { expect, test } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";
import { quickChatTabReferences, startQuickChatFromSetup } from "./quick-chat-helpers";

async function openMobileQuickChat(page: Page): Promise<Locator> {
  await page.goto("/board");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("app-nav-trigger").tap();
  await page.getByTestId("mobile-quick-chat-button").tap();
  const dialog = page.getByRole("dialog", { name: "Assistant" });
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  return dialog;
}

test.describe("mobile quick chat history drawer", () => {
  test("lists conversations by recency in a bottom drawer, exposes rename, and keeps touch targets in the viewport", async ({
    testPage,
  }) => {
    test.setTimeout(120_000);
    const dialog = await openMobileQuickChat(testPage);
    expect(await testPage.evaluate(() => window.matchMedia("(pointer: coarse)").matches)).toBe(
      true,
    );

    const firstStart = testPage.waitForResponse(
      (response) =>
        response.url().includes("/quick-chat") && response.request().method() === "POST",
    );
    await startQuickChatFromSetup(dialog, testPage, undefined, firstStart);
    const first = (await (await firstStart).json()) as { session_id: string };
    const firstReference = `conversation:${first.session_id}`;

    await dialog.getByTestId("quick-chat-new-agent").tap();
    const secondStart = testPage.waitForResponse(
      (response) =>
        response.url().includes("/quick-chat") && response.request().method() === "POST",
    );
    await startQuickChatFromSetup(dialog, testPage, undefined, secondStart);
    const second = (await (await secondStart).json()) as { session_id: string };
    const secondReference = `conversation:${second.session_id}`;

    // Open the phone history drawer from the compact header.
    await dialog.getByTestId("quick-chat-history-toggle").tap();
    const drawer = testPage.getByTestId("quick-chat-history-drawer");
    await expect(drawer).toBeVisible();

    // Most recently active conversation appears first.
    await expect
      .poll(() => quickChatTabReferences(drawer), { timeout: 15_000 })
      .toEqual([secondReference, firstReference]);

    const firstRow = drawer.locator(`[data-tab-reference="${firstReference}"]`);
    await firstRow.getByRole("button", { name: /^Actions for / }).tap();
    await testPage.getByRole("menuitem", { name: "Rename" }).tap();
    const renameInput = firstRow.getByRole("textbox", { name: "Rename chat" });
    await expect(renameInput).toBeVisible();
    await renameInput.fill("Phone renamed");
    await renameInput.press("Enter");
    await expect(firstRow.getByTestId("quick-chat-tab-name")).toHaveText("Phone renamed");

    const sizes = await drawer.locator("[data-tab-reference] button").evaluateAll((buttons) =>
      buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }),
    );
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) {
      expect(size.width).toBeGreaterThanOrEqual(44);
      expect(size.height).toBeGreaterThanOrEqual(44);
    }
    await assertNoDocumentHorizontalOverflow(testPage, "mobile Quick Chat history drawer");
  });
});
