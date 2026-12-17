import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "../../fixtures/test-base";
import { SessionPage } from "../../pages/session-page";
import { dwell, watchWs } from "../../helpers/causal-waits";
import {
  expectLastStoppedSessionRemoval,
  expectLatePromotionAfterRemoval,
  seedStoppedRemovalTask,
} from "../../helpers/session-removal";
import {
  TASK_UNREAD_DOT_LABEL,
  type UnreadSettings,
  captureUnreadSettings,
  cleanupFailingResumeTask,
  failedResumeTail,
  waitForFailedResume,
  observeReadTraffic,
  rowHeight,
  seedFailingResumeTask,
  seedUnreadDotTasks,
  sessionReadState,
  taskUnreadSessionIds,
  waitForTaskUnreadSummary,
} from "../../helpers/unread-divider";

/** Opens the phone task switcher and returns the row for `title`. */
async function openTaskSwitcherRow(page: Page, title: string): Promise<Locator> {
  await page.getByTestId("mobile-task-picker-trigger").tap();
  const row = page.getByRole("dialog").getByTestId("sidebar-task-item").filter({ hasText: title });
  await expect(row).toBeVisible({ timeout: 15_000 });
  return row;
}

test.describe("Mobile task unread dot", () => {
  let baselineSettings: UnreadSettings = {};

  test.beforeEach(async ({ apiClient }) => {
    baselineSettings = await captureUnreadSettings(apiClient);
    await apiClient.saveUserSettings({
      unread_divider: false,
      unread_task_dot: true,
      unread_task_dot_hide_delay_seconds: 0,
    });
  });

  test.afterEach(async ({ apiClient }) => {
    await apiClient.saveUserSettings(baselineSettings);
  });

  // @covers AC-TASKS-TASK-UNREAD-DOT-001.1
  // @covers AC-TASKS-TASK-UNREAD-DOT-001.15
  // @covers AC-TASKS-TASK-UNREAD-DOT-001.16
  test("shows the dot in the task switcher without changing the row", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const seeded = await seedUnreadDotTasks(apiClient, seedData, "Mobile unread dot");

    const ws = watchWs(testPage);
    await testPage.goto(`/t/${seeded.navTaskId}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();
    await testPage.getByTestId("mobile-task-picker-trigger").click();
    const sheet = testPage.getByRole("dialog");
    const targetRow = sheet
      .getByTestId("sidebar-task-item")
      .filter({ hasText: seeded.targetTitle });
    await expect(targetRow).toBeVisible({ timeout: 15_000 });
    const dot = targetRow.getByRole("img", { name: TASK_UNREAD_DOT_LABEL });
    await expect(dot).toHaveCount(0);
    const heightWithoutDot = await rowHeight(targetRow);

    const targetUnread = waitForTaskUnreadSummary(ws, seeded.targetTaskId);
    await apiClient.seedSessionMessage(seeded.targetSessionId, {
      finalReply: true,
      type: "message",
      content: "background reply",
    });

    await targetUnread;
    await expect(dot).toBeVisible();
    expect(await rowHeight(targetRow)).toBe(heightWithoutDot);
    expect(
      await testPage.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);

    // The dot is passive: tapping the row still opens the task.
    await targetRow.tap();
    await expect(testPage).toHaveURL(new RegExp(`/t/${seeded.targetTaskId}`));
  });

  // @covers AC-TASKS-TASK-UNREAD-DOT-001.6
  // @covers AC-TASKS-TASK-UNREAD-DOT-001.15
  test("keeps a session whose resume fails on screen until its failure is read", async ({
    testPage,
    apiClient,
    seedData,
    backend,
  }) => {
    test.setTimeout(240_000);
    const seeded = await seedFailingResumeTask(
      apiClient,
      seedData,
      backend.tmpDir,
      "Mobile failed resume",
    );
    try {
      const unreadIds = () => taskUnreadSessionIds(apiClient, seedData.workspaceId, seeded.taskId);
      const failingState = () => sessionReadState(apiClient, seeded.failingSessionId);
      expect((await failingState()).cursor).toBe(seeded.failingCursor);
      expect(
        (await apiClient.listTaskSessions(seeded.taskId)).sessions.find((item) => item.is_primary)
          ?.id,
      ).toBe(seeded.failingSessionId);
      const traffic = observeReadTraffic(testPage);
      const settled = waitForFailedResume(watchWs(testPage), seeded);
      await testPage.goto(`/t/${seeded.taskId}`);
      const session = new SessionPage(testPage);
      await expect(session.activeChat()).toBeVisible({ timeout: 30_000 });
      await settled;
      expect(
        (await apiClient.listTaskSessions(seeded.taskId)).sessions.find((item) => item.is_primary)
          ?.id,
      ).toBe(seeded.failingSessionId);
      await expect
        .poll(async () => (await failingState()).state, { timeout: 60_000 })
        .toBe("FAILED");
      await dwell(testPage, 1_500, "negative-assertion", "a failed resume must keep focus");
      await expect(session.activeChat()).toHaveAttribute(
        "data-session-id",
        seeded.failingSessionId,
      );
      const failureTail = await failedResumeTail(apiClient, seeded);
      await expect(session.activeChat().getByTestId("session-recovery-card")).toBeVisible();
      await expect(
        session
          .activeChat()
          .getByTestId("session-recovery-card")
          .getByRole("button", { name: "Start fresh session", exact: true }),
      ).toBeVisible();
      await expect(
        session.activeChat().getByText("Failed to resume agent Mock", { exact: false }).first(),
      ).toBeVisible();
      await expect
        .poll(async () => (await failingState()).cursor, { timeout: 15_000 })
        .toBe(failureTail);
      await expect.poll(unreadIds, { timeout: 15_000 }).toEqual([]);
      expect(traffic.markReads.map((read) => read.sessionId)).not.toContain(
        seeded.siblingSessionId,
      );
      expect(
        await testPage.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
      await testPage.screenshot({ path: test.info().outputPath("phone-failed-resume.png") });

      await (await openTaskSwitcherRow(testPage, seeded.navTitle)).tap();
      await expect(testPage).toHaveURL(new RegExp(`/t/${seeded.navTaskId}`));
      await testPage.reload();
      await session.waitForLoad();
      const taskRow = await openTaskSwitcherRow(testPage, seeded.title);
      await expect(taskRow.getByRole("img", { name: TASK_UNREAD_DOT_LABEL })).toHaveCount(0);
      expect((await failingState()).cursor).toBe(failureTail);
    } finally {
      await cleanupFailingResumeTask(apiClient, seeded);
    }
  });
});

// @covers AC-TASKS-TASK-UNREAD-DOT-001.11
test("retires the last stopped session deleted from another client without reloading", async ({
  testPage,
  desktopTestPage,
  apiClient,
  seedData,
}) => {
  await expectLastStoppedSessionRemoval(testPage, desktopTestPage, apiClient, seedData);
  await testPage.screenshot({ path: test.info().outputPath("phone-last-session-removed.png") });
});

// @covers AC-TASKS-TASK-UNREAD-DOT-001.11
test("fills a retired session slot after the later primary promotion", async ({
  testPage,
  desktopTestPage,
  apiClient,
  seedData,
}) => {
  await expectLatePromotionAfterRemoval(testPage, desktopTestPage, apiClient, seedData, true);
  await testPage.screenshot({ path: test.info().outputPath("phone-late-session-promotion.png") });
});

// @covers AC-TASKS-TASK-UNREAD-DOT-001.11, AC-TASKS-TASK-UNREAD-DOT-001.15
test("deletes the displayed session through the phone picker and follows its proven survivor", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  const { task, old } = await seedStoppedRemovalTask(apiClient, seedData);
  const survivor = await apiClient.seedTaskSession(task.task_id, {
    sessionId: randomUUID(),
    agentProfileId: seedData.agentProfileId,
    state: "WAITING_FOR_INPUT",
  });
  await apiClient.setPrimarySession(old.session_id);
  const watcher = watchWs(testPage);
  await testPage.goto(`/t/${task.task_id}`);
  await expect(new SessionPage(testPage).activeChat()).toHaveAttribute(
    "data-session-id",
    old.session_id,
  );
  const documentStart = await testPage.evaluate(() => performance.timeOrigin);
  await testPage.getByTestId("mobile-sessions-pill").tap();
  const picker = testPage.getByRole("dialog", { name: "Sessions", exact: true });
  const row = picker.getByTestId(`mobile-session-row-${old.session_id}`);
  await expect(row).toHaveAttribute("aria-current", "true");
  await row.getByRole("button", { name: "Session actions", exact: true }).tap();
  await testPage.getByRole("menuitem", { name: "Delete", exact: true }).tap();
  const confirmation = testPage.getByTestId("mobile-session-delete-confirm");
  await expect(confirmation).toBeVisible();
  const acknowledged = watcher.waitForResponse("session.delete");
  await confirmation.tap();
  await acknowledged;
  await expect
    .poll(async () =>
      (await apiClient.listTaskSessions(task.task_id)).sessions.map((item) => item.id),
    )
    .toEqual([survivor.session_id]);
  await expect(picker).toBeVisible();
  await expect(row).toHaveCount(0);
  await expect(picker.getByTestId(`mobile-session-row-${survivor.session_id}`)).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(
    testPage.locator(`[data-testid="session-chat"][data-session-id="${old.session_id}"]`),
  ).toHaveCount(0);
  expect(await testPage.evaluate(() => performance.timeOrigin)).toBe(documentStart);
  await expect(
    testPage.getByTestId("toast-message").getByText("Deleting session successful", { exact: true }),
  ).toBeHidden({ timeout: 10_000 });
  await testPage.screenshot({ path: test.info().outputPath("phone-local-session-removed.png") });
});
