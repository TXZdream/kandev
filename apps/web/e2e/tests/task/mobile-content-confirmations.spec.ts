import { test, expect } from "../../fixtures/test-base";
import { startQuickChatFromSetup, waitForSessionSettledBaseline } from "../chat/quick-chat-helpers";
import { waitForFiniteAnimations } from "../../helpers/animations";

test("Quick Chat hosts context reset without losing its draft or dialog", async ({
  testPage,
  apiClient,
  prCapture,
}) => {
  await testPage.goto("/board");
  await testPage.getByTestId("app-nav-trigger").tap();
  await testPage.getByTestId("mobile-quick-chat-button").tap();
  const chat = testPage.getByRole("dialog", { name: "Assistant" });
  const started = await startQuickChatFromSetup(chat, testPage);
  await waitForSessionSettledBaseline(apiClient, started.task_id, started.session_id);
  const reset = chat.getByTestId("reset-context-button");
  await expect(reset).toBeVisible({ timeout: 30_000 });
  const editor = chat.locator(".tiptap.ProseMirror");
  await editor.fill("Keep this unsent mobile draft");
  await reset.tap();
  const step = testPage.getByRole("dialog", { name: "Reset agent context?" });
  // The step relabels the same panel instead of opening a second modal.
  await expect(step).toHaveAttribute("data-testid", "quick-chat-panel");
  await expect(testPage.locator('[data-slot="dialog-content"]')).toHaveCount(1);
  await expect(testPage.locator('[data-slot="drawer-content"]')).toHaveCount(0);
  await expect(step.getByRole("button", { name: "Cancel" })).toBeFocused();
  await waitForFiniteAnimations(step);
  await expect(testPage.getByRole("tooltip")).toHaveCount(0);
  await prCapture.screenshot("quick-chat-context-reset-step", {
    caption: "Quick Chat keeps one modal and the unsent draft behind its context-reset step",
  });
  await step.getByRole("button", { name: "Back" }).tap();
  await expect(chat).toBeVisible();
  await expect(editor).toHaveText("Keep this unsent mobile draft");
  await expect(reset).toBeFocused();
});
