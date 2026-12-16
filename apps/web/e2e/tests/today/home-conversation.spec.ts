import { test, expect } from "../../fixtures/test-base";
import {
  startQuickChatFromSetup,
  sendQuickChatMessage,
  quickChatTabReferences,
} from "../chat/quick-chat-helpers";
import { KanbanPage } from "../../pages/kanban-page";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

test("Home sends once and follows up in the same conversation", async ({
  testPage,
  apiClient,
  isMobile,
}) => {
  test.setTimeout(90000);
  const home = testPage.getByTestId("today-conversation");
  let starts = 0;
  testPage.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname.endsWith("/quick-chat"))
      starts++;
  });
  await testPage.goto("/");
  await expect(home.getByTestId("quick-chat-setup")).toBeVisible();
  const first = 'e2e:message("First answer")';
  const second = 'e2e:message("Second answer")';
  const { session_id } = await startQuickChatFromSetup(home, testPage, first);
  await expect(testPage.getByTestId("assistant-panel")).toBeHidden();
  await expect(home.getByTestId("quick-chat-close")).toHaveCount(0);
  await sendQuickChatMessage(home, testPage, second);
  await expect
    .poll(
      async () => {
        const { messages } = await apiClient.listSessionMessages(session_id);
        return messages.filter((m) => m.author_type === "agent").map((m) => m.content);
      },
      { timeout: 30000 },
    )
    .toContain("Second answer");
  await expect(home.getByText("Second answer", { exact: true }).first()).toBeVisible();
  expect(await quickChatTabReferences(home)).toHaveLength(1);
  await assertNoDocumentHorizontalOverflow(testPage);
  await testPage.keyboard.press("Escape");
  await expect(home.getByTestId("chat-input-area")).toBeVisible();
  const editor = home.locator(".tiptap.ProseMirror");
  await editor.fill("Draft for later");
  await testPage.getByTestId("today-change-history-link").click();
  await expect(testPage.getByTestId("change-history")).toBeVisible();
  await testPage.goBack();
  await expect(editor).toHaveText("Draft for later");
  expect(await quickChatTabReferences(home)).toHaveLength(1);
  if (!isMobile) {
    await new KanbanPage(testPage).openFromSidebar();
    await expect(testPage.getByTestId("assistant-panel")).toBeHidden();
    await testPage.keyboard.press("ControlOrMeta+Shift+q");
    const panel = testPage.getByTestId("quick-chat-panel");
    await expect(panel.locator(".tiptap.ProseMirror")).toHaveText("Draft for later");
    await testPage.getByTestId("sidebar-today").click();
    await expect(editor).toHaveText("Draft for later");
    await expect(testPage.getByTestId("assistant-panel")).toBeHidden();
  }
  await home.getByTestId("quick-chat-new-agent").click();
  await expect(home.getByTestId("task-description-input")).toHaveValue("");
  expect(starts).toBe(1);
});
