import { test, expect } from "../../fixtures/test-base";
import { watchWs } from "../../helpers/causal-waits";
import {
  expectCompositorGridMotion,
  expectReducedStatusMotion,
} from "../../helpers/animation-assertions";
import {
  openQuickChatWithAgent,
  sendQuickChatMessage,
  waitForSessionSettled,
  waitForSessionSettledBaseline,
} from "./quick-chat-helpers";

test.describe("quick chat activity indicators", () => {
  test("shows tab and sidebar running state, then clears a finished state when opened", async ({
    testPage,
    apiClient,
  }) => {
    const ws = watchWs(testPage);
    const created = testPage.waitForResponse(
      (response) =>
        response.url().includes("/quick-chat") && response.request().method() === "POST",
    );
    const dialog = await openQuickChatWithAgent(testPage, true, created);
    const { session_id: sessionId, task_id: taskId } = (await (await created).json()) as {
      session_id: string;
      task_id: string;
    };
    const toggle = dialog.getByTestId("quick-chat-history-toggle");
    const shortcut = testPage.getByTestId("sidebar-quick-chat-shortcut");
    const indicator = shortcut.getByTestId("quick-chat-activity-indicator");

    await expect(toggle).toBeVisible();
    await waitForSessionSettledBaseline(apiClient, taskId, sessionId);
    const completed = ws.waitForEvent("session.turn.completed", {
      where: (payload) => payload.session_id === sessionId,
    });
    const settled = waitForSessionSettled(ws, sessionId);
    await sendQuickChatMessage(dialog, testPage, "/slow 8s");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    const gridStatus = testPage
      .locator('[data-testid="quick-chat-history-row"][data-quick-chat-active]')
      .getByRole("status");
    await expect(gridStatus).toBeVisible();
    await expectCompositorGridMotion(gridStatus);
    await expectReducedStatusMotion(testPage);
    await expectCompositorGridMotion(gridStatus);

    if (await dialog.getByTestId("quick-chat-history-backdrop").isVisible())
      await dialog.page().keyboard.press("Escape");
    await dialog.getByTestId("quick-chat-close").click();
    await expect(dialog).toBeHidden();
    await expect(indicator).toHaveAttribute("data-state", "running");

    await Promise.all([completed, settled]);
    await expect(indicator).toHaveAttribute("data-state", "finished");

    await shortcut.click();
    await expect(
      dialog.getByTestId("user-message-bubble").filter({ hasText: "/slow 8s" }),
    ).toBeVisible();
    await expect(indicator).toHaveCount(0);
    await expect(testPage.getByRole("dialog", { name: "Assistant" })).toBeVisible();

    await testPage.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(indicator).toHaveCount(0);
  });

  test("uses the same running-to-finished state sequence in the tablet header", async ({
    tabletTestPage,
    apiClient,
  }) => {
    const ws = watchWs(tabletTestPage);
    const created = tabletTestPage.waitForResponse(
      (response) =>
        response.url().includes("/quick-chat") && response.request().method() === "POST",
    );
    const dialog = await openQuickChatWithAgent(tabletTestPage, true, created);
    const { session_id: sessionId, task_id: taskId } = (await (await created).json()) as {
      session_id: string;
      task_id: string;
    };
    const toggle = dialog.getByTestId("quick-chat-history-toggle");
    const button = tabletTestPage.getByTestId("tablet-quick-chat-button");
    const indicator = button.getByTestId("quick-chat-activity-indicator");

    await expect(toggle).toBeVisible();
    await waitForSessionSettledBaseline(apiClient, taskId, sessionId);
    const completed = ws.waitForEvent("session.turn.completed", {
      where: (payload) => payload.session_id === sessionId,
    });
    const settled = waitForSessionSettled(ws, sessionId);
    await sendQuickChatMessage(dialog, tabletTestPage, "/slow 8s");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    const gridStatus = tabletTestPage
      .locator('[data-testid="quick-chat-history-row"][data-quick-chat-active]')
      .getByRole("status");
    await expect(gridStatus).toBeVisible();
    await expectCompositorGridMotion(gridStatus);

    if (await dialog.getByTestId("quick-chat-history-backdrop").isVisible())
      await dialog.page().keyboard.press("Escape");
    await dialog.getByTestId("quick-chat-close").click();
    await expect(dialog).toBeHidden();
    await expect(indicator).toHaveAttribute("data-state", "running");

    await Promise.all([completed, settled]);
    await expect(indicator).toHaveAttribute("data-state", "finished");

    await button.click();
    await expect(
      dialog.getByTestId("user-message-bubble").filter({ hasText: "/slow 8s" }),
    ).toBeVisible();
    await expect(indicator).toHaveCount(0);
  });
});
