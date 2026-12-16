import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

const MIN_TOUCH_TARGET_PX = 44;

test.describe("Today Inbox on a phone", () => {
  test("rows and the assistant launcher are touch-sized and nothing overflows", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const task = await apiClient.createTask(seedData.workspaceId, "Mobile today finished task", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });
    await apiClient.updateTaskState(task.id, "COMPLETED");

    await testPage.goto("/");
    await testPage.getByTestId("today-toggle-done").tap();
    const row = testPage.locator(`[data-testid=today-task-row][data-task-id="${task.id}"]`);
    await expect(row).toBeVisible();
    expect((await row.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);

    const send = testPage.getByTestId("today-assistant");
    expect((await send.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
    await assertNoDocumentHorizontalOverflow(testPage, "Today Inbox on a phone");

    await testPage.getByTestId("today-change-history-link").tap();
    await expect(testPage.getByTestId("change-history")).toBeVisible();
    await assertNoDocumentHorizontalOverflow(testPage, "change history on a phone");
  });
});

test("a phone keyboard expands the sheet and keeps the draft visible", async ({ testPage }) => {
  await testPage.goto("/");
  await testPage.getByTestId("today-assistant").tap();
  const panel = testPage.getByTestId("quick-chat-panel");
  const draft = panel.getByTestId("task-description-input");
  await draft.fill("Keep this draft");
  const size = panel.getByTestId("assistant-size");
  await expect(size).toHaveAttribute("aria-pressed", "false");
  await testPage.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { configurable: true, value: 380 });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect(size).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => panel.evaluate((el) => el.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(381);
  await expect(draft).toHaveValue("Keep this draft");
  await testPage.evaluate(() => {
    const viewport = window.visualViewport!;
    Reflect.deleteProperty(viewport, "height");
    viewport.dispatchEvent(new Event("resize"));
  });
  await size.tap();
  await expect(size).toHaveAttribute("aria-pressed", "false");
  await size.evaluate((target) => {
    const point = (clientY: number) => new Touch({ identifier: 1, target, clientX: 250, clientY });
    target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [point(400)] }));
    target.dispatchEvent(
      new TouchEvent("touchend", { bubbles: true, changedTouches: [point(290)] }),
    );
  });
  await expect(size).toHaveAttribute("aria-pressed", "true");
  await expect(draft).toHaveValue("Keep this draft");
});
