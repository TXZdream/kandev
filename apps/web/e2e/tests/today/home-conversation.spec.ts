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
  const home = testPage.getByTestId("quick-chat-panel");
  let starts = 0;
  testPage.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname.endsWith("/quick-chat"))
      starts++;
  });
  await testPage.goto("/");
  await expect(testPage.getByTestId("today-dashboard")).toBeVisible();
  await expect(home).toHaveCount(0);
  await testPage.getByTestId("today-assistant").click();
  await expect(home.getByTestId("quick-chat-setup")).toBeVisible();
  const panel = testPage.getByTestId("assistant-panel");
  const fraction = () =>
    panel.evaluate(
      (el, phone) =>
        phone
          ? el.clientHeight / window.innerHeight
          : el.clientWidth / el.parentElement!.clientWidth,
      Boolean(isMobile),
    );
  await expect.poll(fraction).toBeCloseTo(isMobile ? 0.54 : 0.5, 1);
  const first = 'e2e:message("First answer")';
  const second = 'e2e:message("Second answer")';
  const { session_id } = await startQuickChatFromSetup(home, testPage, first);
  await expect(home.getByTestId("quick-chat-close")).toBeVisible();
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
  await expect(home.getByTestId("timeline-author").last()).toBeVisible();
  await expect(home.getByTestId("timeline-round")).toHaveCount(0);
  await assertNoDocumentHorizontalOverflow(testPage);
  const editor = home.locator(".tiptap.ProseMirror");
  await editor.fill("Draft for later");
  const resize = home.getByTestId("assistant-size");
  await resize.click();
  await expect(resize).toHaveAttribute("aria-pressed", "true");
  await expect(editor).toHaveText("Draft for later");
  await expect
    .poll(() => panel.evaluate((el) => el.clientWidth / window.innerWidth))
    .toBeGreaterThan(0.95);
  await resize.press("Escape");
  await expect.poll(fraction).toBeCloseTo(isMobile ? 0.54 : 0.5, 1);
  await expect(resize).toHaveAttribute("aria-pressed", "false");
  await home.getByTestId("quick-chat-close").click();
  await expect(home).toBeHidden();
  await testPage.getByTestId("today-change-history-link").click();
  await expect(testPage.getByTestId("change-history")).toBeVisible();
  await testPage.goBack();
  await testPage.getByTestId("today-assistant").click();
  await expect(editor).toHaveText("Draft for later");
  expect(await quickChatTabReferences(home)).toHaveLength(1);
  if (!isMobile) {
    await new KanbanPage(testPage).openFromSidebar();
    await expect(editor).toHaveText("Draft for later");
    await testPage.getByTestId("sidebar-today").click();
    await expect(editor).toHaveText("Draft for later");
  }
  await home.getByTestId("quick-chat-new-agent").click();
  await expect(home.getByTestId("task-description-input")).toHaveValue("");
  expect(starts).toBe(1);
});

test("Home keeps activity detail independent from the reply", async ({
  testPage,
  apiClient,
  isMobile,
}) => {
  test.setTimeout(90000);
  await testPage.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await testPage.goto("/");
  const home = testPage.getByTestId("quick-chat-panel");
  await expect(testPage.getByTestId("today-dashboard")).toBeVisible();
  await expect(home).toHaveCount(0);
  await testPage.getByTestId("today-assistant").click();
  await expect(home.getByTestId("quick-chat-setup")).toBeVisible();
  const { session_id: id } = await startQuickChatFromSetup(
    home,
    testPage,
    'e2e:message("Ready to review.")',
  );
  await expect(home.getByText("Ready to review.", { exact: true }).first()).toBeVisible();
  await apiClient.seedSessionMessage(id, {
    newTurn: true,
    authorType: "user",
    type: "message",
    content: "Review the release notes and summarize the changes to the home screen.",
  });
  await apiClient.seedSessionMessage(id, {
    type: "thinking",
    content: "Check the scope of the changes.\n\nCompare both documents.",
  });
  for (const path of ["CHANGELOG.md", "docs/public/today-and-task-thread.md"]) {
    await apiClient.seedSessionMessage(id, {
      type: "tool_read",
      content: path,
      metadata: {
        tool_call_id: path,
        status: "complete",
        duration_ms: 600,
        normalized: {
          read_file: {
            file_path: path,
            output: { content: "Release notes excerpt", line_count: 1 },
          },
        },
      },
    });
  }
  await apiClient.seedSessionMessage(id, {
    type: "message",
    authorType: "agent",
    content: "The assistant now replies directly on the home screen.",
  });
  await testPage.reload();
  await testPage.getByTestId("today-assistant").click();
  const phase = home.getByRole("button", { name: /3 steps/ });
  await expect(phase).toHaveAttribute("aria-expanded", "false");
  await expect(home.getByTestId("timeline-round")).toContainText("2 files read");
  await phase.press("Enter");
  const preview = home.getByTestId("thinking-message-preview");
  await expect(preview).toBeVisible();
  await expect(home.getByText("<1s", { exact: true })).toHaveCount(2);
  await assertNoDocumentHorizontalOverflow(testPage);
  for (const width of isMobile ? [360] : [1280, 768]) {
    await testPage.setViewportSize({ width, height: isMobile ? 780 : 880 });
    for (const colorScheme of ["light", "dark"] as const) {
      await testPage.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await expect(testPage.locator("html")).toHaveClass(new RegExp(colorScheme));
      await assertNoDocumentHorizontalOverflow(testPage);
    }
  }
  await preview.click();
  await expect(home.getByText("Compare both documents.", { exact: true })).toBeVisible();
  await phase.press("Space");
  await expect(preview).toBeHidden();
  await expect(
    home.getByText("The assistant now replies directly on the home screen.", { exact: true }),
  ).toBeVisible();
});
