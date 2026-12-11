import { test, expect } from "../../fixtures/test-base";
import {
  openSeededQuickChatReply,
  SELECTED_REPLY_TEXT,
  selectAgentReplyText,
} from "./agent-message-comments-helpers";

test.describe("Agent message comments on mobile", () => {
  test("keeps the comment drawer interactive inside Quick Chat", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const { dialog, body } = await openSeededQuickChatReply(
      testPage,
      apiClient,
      seedData,
      "Mobile Quick Chat Message Comments",
    );

    await selectAgentReplyText(body, SELECTED_REPLY_TEXT);
    await dialog.getByTestId("agent-message-comment-trigger").click();
    const drawer = testPage.getByTestId("agent-message-comment-drawer");
    await expect(drawer).toBeVisible();
    const input = drawer.getByTestId("agent-message-comment-input");
    await input.fill("Keep this mobile Quick Chat context.");
    await expect(input).toHaveValue("Keep this mobile Quick Chat context.");
    await drawer.getByTestId("agent-message-comment-add").click();

    await expect(drawer).not.toBeVisible();
    await expect(dialog.getByText("1 message comment", { exact: true })).toBeVisible();
  });
});
