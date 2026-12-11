import type { Locator } from "@playwright/test";
import { expect } from "../../fixtures/test-base";

export const COMPOSER_HISTORY_PROMPT = Array.from(
  { length: 30 },
  (_, index) =>
    `e2e:message(${JSON.stringify(`Transcript entry ${index + 1}: ${"Review the implementation and record the result. ".repeat(4)}`)})`,
).join("\n");

/** Keeps the transcript near its end while exposing every navigation control. */
export async function revealTranscriptControls(chat: Locator): Promise<void> {
  const list = chat.locator(".chat-message-list");
  await expect
    .poll(() => list.evaluate((element) => element.scrollHeight - element.clientHeight))
    .toBeGreaterThan(200);
  await list.evaluate((element) => {
    element.scrollTop = Math.max(0, element.scrollHeight - element.clientHeight - 80);
  });
  await expect(chat.getByTestId("jump-to-latest-button")).toBeVisible();
  await expect(chat.getByTestId("auto-scroll-toggle-button")).toBeVisible();
  await expect(chat.getByTestId("scroll-to-start-button")).toBeVisible();
  await expect(chat.getByTestId("scroll-to-last-prompt-button")).toBeVisible();
}
