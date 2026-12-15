import { randomUUID } from "node:crypto";
import { test, expect } from "../../fixtures/test-base";
import { SessionPage } from "../../pages/session-page";
import { KanbanPage } from "../../pages/kanban-page";
import { dwell, watchWs } from "../../helpers/causal-waits";
import {
  expectLastStoppedSessionRemoval,
  expectLatePromotionAfterRemoval,
} from "../../helpers/session-removal";
import {
  holdRemovalMembership,
  holdInitialMembership,
  holdInitialTaskIdentity,
  REMOVAL_PRIMARY_TEXT,
  seedRemovalChoiceTask,
} from "../../helpers/session-removal";
import { waitForActiveTaskSession, waitForTaskSessionsSettled } from "../../helpers/session-store";
import {
  captureUnreadSettings,
  observeReadTraffic,
  sessionReadState,
  type UnreadSettings,
  cleanupFailingResumeTask,
  seedFailingResumeTask,
  waitForFailedResume,
  newestStoredMessageId,
} from "../../helpers/unread-divider";
import { expectPrimarySwapDuringRouteAdmission } from "../../helpers/session-route-admission";

// Following confirmed removal must not require a full document reload.
test("follows a stopped primary deleted from another client without reloading", async ({
  testPage,
  desktopTestPage,
  apiClient,
  seedData,
}) => {
  const task = await apiClient.seedTask(seedData.workspaceId, "Remote primary removal", {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
  });
  const old = await apiClient.seedTaskSession(task.task_id, {
    sessionId: randomUUID(),
    agentProfileId: seedData.agentProfileId,
    state: "FAILED",
    completedAt: new Date().toISOString(),
    errorMessage: "Stored failure before removal",
  });
  const next = await apiClient.seedTaskSession(task.task_id, {
    sessionId: randomUUID(),
    agentProfileId: seedData.agentProfileId,
    state: "WAITING_FOR_INPUT",
  });
  await apiClient.seedSessionMessage(old.session_id, {
    type: "error",
    content: "Stored failure before removal",
  });
  await apiClient.setPrimarySession(old.session_id);
  const observer = new SessionPage(testPage);
  const deletingClient = new SessionPage(desktopTestPage);
  await testPage.goto(`/t/${task.task_id}`);
  await observer.waitForLoad();
  await expect(observer.activeChat()).toHaveAttribute("data-session-id", old.session_id);
  await desktopTestPage.goto(`/t/${task.task_id}`);
  await deletingClient.waitForLoad();
  await expect(deletingClient.activeChat()).toHaveAttribute("data-session-id", old.session_id);
  const before = (await apiClient.listTaskSessions(task.task_id)).sessions;
  expect(before.find((row) => row.is_primary)?.id).toBe(old.session_id);
  expect(before.find((row) => row.id === old.session_id)?.state).toBe("FAILED");
  const documentStart = await testPage.evaluate(() => performance.timeOrigin);

  await deletingClient.openSessionActions(old.session_id);
  await deletingClient.contextMenuItem("Delete").click();
  const confirmation = desktopTestPage.getByTestId("mobile-session-delete-confirmation");
  await expect(confirmation).toBeVisible();
  await confirmation.getByTestId("mobile-session-delete-confirm").click();

  await expect
    .poll(async () => {
      const { sessions } = await apiClient.listTaskSessions(task.task_id);
      return sessions.map((row) => ({ id: row.id, primary: row.is_primary }));
    })
    .toEqual([{ id: next.session_id, primary: true }]);
  await expect(observer.activeChat()).toHaveAttribute("data-session-id", next.session_id, {
    timeout: 15_000,
  });
  await expect(observer.sessionRow(old.session_id)).toHaveCount(0);
  expect(await testPage.evaluate(() => performance.timeOrigin)).toBe(documentStart);
});

test("follows removal of the primary after a failed resume", async ({
  testPage,
  desktopTestPage,
  apiClient,
  seedData,
  backend,
}) => {
  test.setTimeout(240_000);
  const seeded = await seedFailingResumeTask(
    apiClient,
    seedData,
    backend.tmpDir,
    "Remote retained failure removal",
  );
  try {
    const observer = new SessionPage(testPage);
    const deletingClient = new SessionPage(desktopTestPage);
    const watcher = watchWs(testPage);
    const failed = waitForFailedResume(watcher, seeded);
    await testPage.goto(`/t/${seeded.taskId}`);
    await expect(observer.activeChat()).toBeVisible({ timeout: 30_000 });
    await failed;
    await expect(observer.activeChat()).toHaveAttribute("data-session-id", seeded.failingSessionId);
    await expect(observer.activeChat().getByTestId("session-recovery-card")).toBeVisible();
    const before = (await apiClient.listTaskSessions(seeded.taskId)).sessions;
    expect(before.find((row) => row.is_primary)?.id).toBe(seeded.failingSessionId);
    expect(before.find((row) => row.id === seeded.failingSessionId)?.state).toBe("FAILED");
    const documentStart = await testPage.evaluate(() => performance.timeOrigin);

    await desktopTestPage.goto(`/t/${seeded.taskId}`);
    await deletingClient.waitForLoad();
    const removed = watcher.waitForEvent("session.removed", {
      where: (payload) => payload.session_id === seeded.failingSessionId,
    });
    await deletingClient.openSessionActions(seeded.failingSessionId);
    await deletingClient.contextMenuItem("Delete").click();
    const confirmation = desktopTestPage.getByTestId("mobile-session-delete-confirmation");
    await expect(confirmation).toBeVisible();
    await confirmation.getByTestId("mobile-session-delete-confirm").click();
    await removed;
    await expect
      .poll(async () => {
        const { sessions } = await apiClient.listTaskSessions(seeded.taskId);
        return sessions.map((row) => ({ id: row.id, primary: row.is_primary }));
      })
      .toEqual([{ id: seeded.siblingSessionId, primary: true }]);
    await expect(observer.activeChat()).toHaveAttribute("data-session-id", seeded.siblingSessionId);
    await expect(observer.sessionRow(seeded.failingSessionId)).toHaveCount(0);
    expect(await testPage.evaluate(() => performance.timeOrigin)).toBe(documentStart);
  } finally {
    await cleanupFailingResumeTask(apiClient, seeded);
  }
});

// @covers AC-TASKS-TASK-UNREAD-DOT-001.11
test("retires the last stopped session deleted from another client without reloading", async ({
  testPage,
  desktopTestPage,
  apiClient,
  seedData,
}) => {
  await expectLastStoppedSessionRemoval(testPage, desktopTestPage, apiClient, seedData);
});

// @covers AC-TASKS-TASK-UNREAD-DOT-001.11
test("fills a retired session slot after the later primary promotion", async ({
  testPage,
  desktopTestPage,
  apiClient,
  seedData,
}) => {
  await expectLatePromotionAfterRemoval(testPage, desktopTestPage, apiClient, seedData);
});

test.describe("owned removal transcript visibility", () => {
  let baseline: UnreadSettings = {};
  let preventAutoStart = false;
  let previewEnabled = false;
  test.beforeEach(async ({ testPage, apiClient }) => {
    await new KanbanPage(testPage).goto();
    baseline = await captureUnreadSettings(apiClient);
    const { settings } = await apiClient.getUserSettings();
    preventAutoStart = settings.prevent_auto_start_agent_on_open === true;
    previewEnabled = settings.enable_preview_on_click === true;
    await apiClient.saveUserSettings({
      unread_divider: false,
      unread_task_dot: true,
      unread_task_dot_hide_delay_seconds: 0,
      prevent_auto_start_agent_on_open: true,
    });
  });
  test.afterEach(async ({ apiClient }) => {
    await apiClient.saveUserSettings({
      ...baseline,
      prevent_auto_start_agent_on_open: preventAutoStart,
      enable_preview_on_click: previewEnabled,
    });
  });

  for (const local of [false, true]) {
    test(`settles ${local ? "confirmed local" : "remote"} removal on an ordinary foreground membership refresh after proof failure`, async ({
      testPage,
      desktopTestPage,
      apiClient,
      seedData,
    }) => {
      const { task, old, primary, other } = await seedRemovalChoiceTask(apiClient, seedData);
      await apiClient.seedTaskSession(task.task_id, {
        sessionId: other.session_id,
        agentProfileId: seedData.agentProfileId,
        state: "COMPLETED",
        completedAt: new Date().toISOString(),
      });
      await apiClient.setPrimarySession(old.session_id);
      const observer = new SessionPage(testPage);
      const watcher = watchWs(testPage);
      const traffic = observeReadTraffic(testPage);
      await testPage.goto(`/t/${task.task_id}`);
      await expect(observer.activeChat()).toHaveAttribute("data-session-id", old.session_id);
      await waitForTaskSessionsSettled(testPage, task.task_id);
      const tail = await newestStoredMessageId(apiClient, primary.session_id);
      const failed = Promise.withResolvers<void>();
      let fresh = false;
      let positiveReads = 0;
      const pattern = `**/api/v1/tasks/${task.task_id}/sessions`;
      const routeMembership = async (route: import("@playwright/test").Route) => {
        if (!fresh) {
          await route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({ error: "temporary proof failure" }),
          });
          failed.resolve();
        } else {
          positiveReads++;
          await route.continue();
        }
      };
      await testPage.route(pattern, routeMembership);
      try {
        const removed = local
          ? Promise.resolve()
          : watcher.waitForEvent("session.removed", {
              where: (payload) => payload.session_id === old.session_id,
            });
        const promoted = watcher.waitForEvent("task.updated", {
          where: (payload) =>
            payload.task_id === task.task_id && payload.primary_session_id === primary.session_id,
        });
        if (local) {
          await observer.openSessionActions(old.session_id);
          await testPage.getByRole("menuitem", { name: "Delete", exact: true }).click();
          await testPage.getByTestId("mobile-session-delete-confirm").click();
        } else {
          await apiClient.saveUserSettings({ enable_preview_on_click: true });
          await desktopTestPage.goto(
            `/board?workflowId=${seedData.workflowId}&taskId=${task.task_id}&sessionId=${old.session_id}`,
          );
          await desktopTestPage.bringToFront();
          const preview = desktopTestPage.getByTestId("task-preview-panel");
          await expect(preview.locator('[data-testid="session-chat"]:visible')).toHaveAttribute(
            "data-session-id",
            old.session_id,
          );
          await preview
            .getByTestId(`preview-session-tab-${old.session_id}`)
            .click({ button: "right" });
          await desktopTestPage.getByRole("menuitem", { name: "Delete", exact: true }).click();
          await desktopTestPage.getByTestId("session-delete-confirm").click();
        }
        await Promise.all([removed, promoted, failed.promise]);
        await dwell(
          testPage,
          500,
          "negative-assertion",
          "Failed absence reads must retain the predecessor until independent proof",
        );
        if (local) {
          await waitForActiveTaskSession(testPage, task.task_id, null);
          await expect(
            testPage.locator('[data-testid="session-chat"][data-session-id]:visible'),
          ).toHaveCount(0);
          await expect(observer.sessionRow(old.session_id)).toHaveCount(0);
          await desktopTestPage.bringToFront();
        } else {
          await waitForActiveTaskSession(testPage, task.task_id, old.session_id);
        }
        expect((await sessionReadState(apiClient, primary.session_id)).cursor).toBeNull();
        fresh = true;
        await testPage.bringToFront();
        // Headless contexts can remain visible when another page is brought forward.
        await testPage.evaluate(() => window.dispatchEvent(new Event("focus")));
        await waitForActiveTaskSession(testPage, task.task_id, primary.session_id);
        await expect(observer.activeChat()).toHaveAttribute("data-session-id", primary.session_id);
        await expect
          .poll(async () => (await sessionReadState(apiClient, primary.session_id)).cursor)
          .toBe(tail);
        expect(traffic.markReads).toContainEqual({
          sessionId: primary.session_id,
          messageId: tail,
        });
        expect(positiveReads).toBeGreaterThan(0);
        await expect(observer.sessionRow(old.session_id)).toHaveCount(0);
        expect((await sessionReadState(apiClient, other.session_id)).cursor).toBeNull();
        expect(traffic.agentStarts()).toEqual([]);
        await testPage.screenshot({
          path: test
            .info()
            .outputPath(`membership-proof-foreground-${local ? "local" : "remote"}.png`),
        });
      } finally {
        await testPage.unroute(pattern, routeMembership);
      }
    });
  }

  // @covers AC-TASKS-TASK-UNREAD-DOT-001.6, AC-TASKS-TASK-UNREAD-DOT-001.17
  test("uses the post-swap primary across independent initial HTTP legs", async ({
    testPage,
    desktopTestPage,
    apiClient,
    seedData,
  }) => {
    await expectPrimarySwapDuringRouteAdmission(testPage, desktopTestPage, apiClient, seedData);
    await testPage.screenshot({ path: test.info().outputPath("primary-snapshot-reconciled.png") });
  });

  // @covers AC-TASKS-TASK-UNREAD-DOT-001.6, AC-TASKS-TASK-UNREAD-DOT-001.17
  test("uses a primary created after the initial membership snapshot", async ({
    testPage,
    desktopTestPage,
    apiClient,
    seedData,
  }) => {
    await expectPrimarySwapDuringRouteAdmission(testPage, desktopTestPage, apiClient, seedData, {
      createAfterMembership: true,
    });
    await testPage.screenshot({ path: test.info().outputPath("created-primary-reconciled.png") });
  });

  // @covers AC-TASKS-TASK-UNREAD-DOT-001.6, AC-TASKS-TASK-UNREAD-DOT-001.17
  test("keeps a proven conversation despite unrelated primary refresh failure", async ({
    testPage,
    desktopTestPage,
    apiClient,
    seedData,
  }) => {
    await expectPrimarySwapDuringRouteAdmission(testPage, desktopTestPage, apiClient, seedData, {
      explicitMember: true,
    });
    await testPage.screenshot({ path: test.info().outputPath("explicit-member-primary-skew.png") });
  });

  // @covers AC-TASKS-TASK-UNREAD-DOT-001.6, AC-TASKS-TASK-UNREAD-DOT-001.11
  test("hydrates a Preview-to-workbench route when initial membership is retired", async ({
    testPage,
    desktopTestPage,
    apiClient,
    seedData,
  }) => {
    await apiClient.saveUserSettings({ enable_preview_on_click: true });
    const { task, old, primary, other } = await seedRemovalChoiceTask(apiClient, seedData);
    await apiClient.seedTaskSession(task.task_id, {
      sessionId: other.session_id,
      agentProfileId: seedData.agentProfileId,
      state: "COMPLETED",
      completedAt: new Date().toISOString(),
    });
    await apiClient.seedTaskSession(task.task_id, {
      sessionId: old.session_id,
      agentProfileId: seedData.agentProfileId,
      state: "WAITING_FOR_INPUT",
    });
    await apiClient.setPrimarySession(old.session_id);
    await apiClient.seedTaskSession(task.task_id, {
      sessionId: old.session_id,
      agentProfileId: seedData.agentProfileId,
      state: "FAILED",
      completedAt: new Date().toISOString(),
      errorMessage: "Removed conversation",
    });
    for (const page of [testPage, desktopTestPage]) {
      await page.goto(`/board?taskId=${task.task_id}&sessionId=${old.session_id}`);
      await expect(
        page.getByTestId("task-preview-panel").locator('[data-testid="session-chat"]:visible'),
      ).toHaveAttribute("data-session-id", old.session_id);
    }
    const gate = await holdInitialMembership(testPage, task.task_id, old.session_id);
    const taskGate = await holdInitialTaskIdentity(testPage, task.task_id, old.session_id);
    const reads = observeReadTraffic(testPage);
    const primaryTail = await newestStoredMessageId(apiClient, primary.session_id);
    try {
      const started = await testPage.evaluate(() => performance.timeOrigin);
      await testPage
        .getByTestId("task-preview-panel")
        .getByRole("button", { name: "Open full page" })
        .click();
      await Promise.all([gate.queued, taskGate.queued]);
      await dwell(
        testPage,
        1500,
        "negative-assertion",
        "Initial route membership must settle before acknowledgement",
      );
      expect((await sessionReadState(apiClient, old.session_id)).cursor).toBeNull();
      const preview = desktopTestPage.getByTestId("task-preview-panel");
      await preview.getByTestId(`preview-session-tab-${old.session_id}`).click({ button: "right" });
      await desktopTestPage.getByRole("menuitem", { name: "Delete", exact: true }).click();
      await desktopTestPage.getByTestId("session-delete-confirm").click();
      await waitForActiveTaskSession(testPage, task.task_id, primary.session_id);
      const membership = await apiClient.listTaskSessions(task.task_id);
      expect(membership.sessions.map((row) => row.id)).toEqual([
        other.session_id,
        primary.session_id,
      ]);
      expect(membership.sessions.find((row) => row.is_primary)?.id).toBe(primary.session_id);
      gate.release();
      taskGate.release();
      const session = new SessionPage(testPage);
      await expect(session.activeChat()).toHaveAttribute("data-session-id", primary.session_id);
      await expect(
        session.activeChat().getByText(REMOVAL_PRIMARY_TEXT, { exact: true }),
      ).toBeVisible();
      await expect
        .poll(async () => (await sessionReadState(apiClient, primary.session_id)).cursor)
        .toBe(primaryTail);
      expect(await testPage.evaluate(() => performance.timeOrigin)).toBe(started);
      await dwell(
        testPage,
        1500,
        "negative-assertion",
        "The newer completed sibling was not selected",
      );
      expect((await sessionReadState(apiClient, other.session_id)).cursor).toBeNull();
      expect(reads.markReads.filter((read) => read.sessionId === other.session_id)).toEqual([]);
      await testPage.screenshot({
        path: test.info().outputPath("initial-membership-recovered.png"),
      });
    } finally {
      await gate.dispose();
      await taskGate.dispose();
    }
  });

  // @covers AC-TASKS-TASK-UNREAD-DOT-001.6, AC-TASKS-TASK-UNREAD-DOT-001.11
  test("keeps a terminal passthrough fallback unread until explicit selection", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const { task, old, primary } = await seedRemovalChoiceTask(apiClient, seedData);
    const fallback = await apiClient.seedAutomationTaskSession(task.task_id, "COMPLETED", false, {
      isPassthrough: true,
    });
    await apiClient.setPrimarySession(old.session_id);
    const proof = await holdRemovalMembership(testPage, task.task_id, old.session_id);
    const watcher = watchWs(testPage);
    const traffic = observeReadTraffic(testPage);
    const session = new SessionPage(testPage);
    try {
      await testPage.goto(`/t/${task.task_id}`);
      await expect(session.activeChat()).toHaveAttribute("data-session-id", old.session_id);
      await session.openSessionPicker();
      await expect(session.sessionRow(fallback.id)).toBeVisible();
      expect((await sessionReadState(apiClient, fallback.id)).cursor).toBeNull();
      const promoted = watcher.waitForEvent("task.updated", {
        where: (payload) =>
          payload.task_id === task.task_id && payload.primary_session_id === primary.session_id,
      });
      await apiClient.setPrimarySession(primary.session_id);
      await promoted;
      proof.arm();
      await session.openSessionActions(old.session_id);
      await session.contextMenuItem("Delete").click();
      const acknowledged = watcher.waitForResponse("session.delete");
      await testPage.getByTestId("mobile-session-delete-confirm").click();
      await acknowledged;
      await proof.queued;
      await waitForActiveTaskSession(testPage, task.task_id, null);
      const tail = await apiClient.seedSessionMessage(fallback.id, {
        type: "message",
        content: "Terminal passthrough output delivered behind an owned gap",
      });
      await dwell(
        testPage,
        1500,
        "negative-assertion",
        "A terminal passthrough recovery transcript cannot acknowledge its hidden fallback",
      );
      expect((await sessionReadState(apiClient, fallback.id)).cursor).toBeNull();
      expect(
        traffic.markReads.filter(
          (read) => read.sessionId === fallback.id && read.messageId === tail.messageId,
        ),
      ).toEqual([]);
      proof.release();
      await waitForActiveTaskSession(testPage, task.task_id, primary.session_id);
      await session.selectSession(fallback.id);
      await expect(session.activeChat()).toHaveAttribute("data-session-id", fallback.id);
      await expect
        .poll(async () => (await sessionReadState(apiClient, fallback.id)).cursor)
        .toBe(tail.messageId);
      await new KanbanPage(testPage).goto();
      await apiClient.saveUserSettings({ enable_preview_on_click: true });
      const previewTail = await apiClient.seedSessionMessage(fallback.id, {
        type: "message",
        content: "Passthrough preview is not a read acknowledgement",
      });
      await testPage.goto(`/board?taskId=${task.task_id}&sessionId=${fallback.id}`);
      const preview = testPage.getByTestId("task-preview-panel");
      await expect(preview.locator('[data-testid="session-chat"]:visible')).toHaveAttribute(
        "data-session-id",
        fallback.id,
      );
      await expect(
        preview.getByText("Passthrough preview is not a read acknowledgement", { exact: true }),
      ).toBeVisible();
      await dwell(
        testPage,
        1500,
        "negative-assertion",
        "Preview must preserve its read-only policy for a terminal passthrough transcript",
      );
      expect((await sessionReadState(apiClient, fallback.id)).cursor).toBe(tail.messageId);
      await testPage.goto(`/t/${task.task_id}`);
      await expect(session.activeChat()).toHaveAttribute("data-session-id", primary.session_id);
      await session.selectSession(fallback.id);
      await expect
        .poll(async () => (await sessionReadState(apiClient, fallback.id)).cursor)
        .toBe(previewTail.messageId);
      await testPage.screenshot({ path: test.info().outputPath("passthrough-explicit-read.png") });
    } finally {
      await proof.dispose();
    }
  });
});
