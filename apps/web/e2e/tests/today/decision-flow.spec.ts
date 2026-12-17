import {
  seedInboxPRAttention,
  refreshAndWaitForInboxPRAttention,
} from "../../helpers/inbox-pr-attention";
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";
import { activeSessionId, seedClarificationSession } from "../../helpers/clarification";
import { SessionPage } from "../../pages/session-page";
import { waitForAgentMessage } from "../../helpers/session";

async function checkAccessibility(page: Page, selector: string) {
  const scan = await new AxeBuilder({ page })
    .include(selector)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(scan.violations).toEqual([]);
}

async function choose(action: Locator, mobile: boolean) {
  await expect(action).toBeVisible();
  const reduced = await action.evaluate((element) => {
    const style = getComputedStyle(element);
    return style.transitionProperty === "none" || style.transitionDuration === "0s";
  });
  expect(reduced).toBe(true);
  if (!mobile) return action.click();
  const box = await action.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  await action.tap();
}

async function checkDecision(page: Page, region: string, mobile: boolean) {
  const card = page.getByTestId(region).getByTestId("confirmation-card");
  await expect(card).toHaveAttribute("data-status", "held");
  await expect(card).toContainText("Delete task");
  await assertNoDocumentHorizontalOverflow(page, region);
  if (mobile) {
    for (const action of await card.getByRole("button").all()) {
      const box = await action.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    }
  }
  await checkAccessibility(page, `[data-testid="${region}"] [data-testid="confirmation-card"]`);
  return card;
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`resolves a thread decision in Today in ${colorScheme} mode`, async ({
    testPage,
    apiClient,
    seedData,
    isMobile,
  }) => {
    test.setTimeout(90_000);
    await testPage.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const target = await apiClient.createTask(seedData.workspaceId, "Obsolete draft", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });
    const session = await apiClient.startConfigChat(
      seedData.workspaceId,
      seedData.agentProfileId,
      [
        `e2e:mcp:kandev:delete_task_kandev(${JSON.stringify({ task_id: target.id })})`,
        'e2e:message("Deletion requested")',
      ].join("\n"),
    );
    await waitForAgentMessage(apiClient, session.session_id, "Deletion requested", 30_000);
    await testPage.goto(`/t/${session.task_id}`);
    await expect(testPage.locator("html")).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
    await checkDecision(testPage, "task-thread-decisions", isMobile);
    await testPage.goto("/");
    const card = await checkDecision(testPage, "today-inbox", isMobile);
    const exists = async () =>
      (await apiClient.listTasks(seedData.workspaceId)).tasks.some((t) => t.id === target.id);
    expect(await exists()).toBe(true);
    const confirm = card.getByTestId("hold-confirm");
    const confirmed = testPage.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().includes(`/workspaces/${seedData.workspaceId}/holds/`) &&
        response.url().endsWith("/confirm"),
    );
    if (isMobile) await confirm.tap();
    else await confirm.click();
    expect((await confirmed).status()).toBe(200);
    await expect(card).toHaveCount(0);
    expect(await exists()).toBe(false);
    await testPage.goto(`/t/${session.task_id}`);
    await expect(testPage.getByTestId("task-thread")).toBeVisible();
    await expect(
      testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card"),
    ).toHaveCount(0);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`answers a pinned question from Today in ${colorScheme} mode`, async ({
    testPage,
    apiClient,
    seedData,
    isMobile,
  }) => {
    test.setTimeout(90_000);
    await testPage.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const title = "Choose a database";
    const session = await seedClarificationSession(testPage, apiClient, seedData, title, {
      scenario: "clarification",
    });
    await expect(session.clarificationOverlay()).toBeVisible({ timeout: 30_000 });
    const id = await activeSessionId(testPage);
    if (!id) throw new Error("Missing question session");
    await expect(testPage.locator("html")).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
    await checkAccessibility(
      testPage,
      '[data-testid="task-thread"] [data-testid="clarification-overlay"]',
    );
    await testPage.goto("/");
    const row = testPage
      .getByTestId("today-needs-you-list")
      .getByTestId("needs-you-inbox-row")
      .filter({ hasText: title });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await choose(row.getByTestId("needs-you-inbox-row-toggle"), isMobile);
    const overlay = row.getByTestId("clarification-overlay");
    await expect(overlay).toBeVisible();
    await choose(
      overlay.getByTestId("clarification-option").filter({ hasText: "PostgreSQL" }),
      isMobile,
    );
    await assertNoDocumentHorizontalOverflow(testPage, "Today question");
    await checkAccessibility(
      testPage,
      '[data-testid="today-needs-you-list"] [data-testid="needs-you-inbox-row"]',
    );
    await choose(overlay.getByTestId("clarification-custom-submit"), isMobile);
    await expect(row).toHaveCount(0, { timeout: 15_000 });
    await waitForAgentMessage(apiClient, id, "You answered:", 30_000);
  });
}

test.describe("Permission decisions", () => {
  test.beforeAll(async ({ backend }) => {
    await backend.restart({ AGENTCTL_AUTO_APPROVE_PERMISSIONS: "false" });
  });
  test.afterAll(async ({ backend }) => {
    await backend.restart({ AGENTCTL_AUTO_APPROVE_PERMISSIONS: "true" });
  });
  for (const colorScheme of ["light", "dark"] as const) {
    test(`resolves a pending permission in ${colorScheme} mode`, async ({
      testPage,
      apiClient,
      seedData,
      isMobile,
    }) => {
      test.setTimeout(90_000);
      await testPage.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const task = await apiClient.createTaskWithAgent(
        seedData.workspaceId,
        "Check command access",
        seedData.agentProfileId,
        {
          description: "/e2e:permission-flow",
          workflow_id: seedData.workflowId,
          workflow_step_id: seedData.startStepId,
          repository_ids: [seedData.repositoryId],
        },
      );
      if (!task.session_id) throw new Error("Missing permission session");
      await testPage.goto(`/t/${task.id}`);
      const session = new SessionPage(testPage);
      await session.waitForLoad();
      await expect(session.permissionActionRows()).toHaveCount(1, { timeout: 30_000 });
      await expect(testPage.locator("html")).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
      await assertNoDocumentHorizontalOverflow(testPage, "Thread permission");
      await checkAccessibility(testPage, '[data-testid="permission-action-row"]');
      const approve = colorScheme === "light";
      await choose(
        session
          .permissionActionRows()
          .getByTestId(approve ? "permission-approve" : "permission-reject"),
        isMobile,
      );
      await waitForAgentMessage(
        apiClient,
        task.session_id,
        approve ? "Permission was granted" : "Permission was denied",
        30_000,
      );
      await testPage.reload();
      await session.waitForLoad();
      await expect(session.permissionActionRows()).toHaveCount(0);
    });
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`opens review and failure rows from Today in ${colorScheme} mode`, async ({
    testPage,
    apiClient,
    seedData,
    isMobile,
  }) => {
    test.setTimeout(120_000);
    await testPage.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const review = await seedInboxPRAttention(apiClient, seedData);
    const reason = "Could not finish the deployment because a required input is missing.";
    const failed = await apiClient.seedTask(seedData.workspaceId, "Deploy to staging", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });
    await apiClient.seedTaskSession(failed.task_id, {
      state: "FAILED",
      completedAt: new Date().toISOString(),
      errorMessage: reason,
    });
    await apiClient.updateTaskState(failed.task_id, "FAILED");
    await testPage.goto("/");
    await expect(testPage.locator("html")).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
    const list = testPage.getByTestId("today-needs-you-list");
    const prRow = list.getByTestId("pr-attention-row").filter({ hasText: review.title });
    const failure = list.getByTestId("failed-inbox-row").filter({ hasText: "Deploy to staging" });
    await expect(failure).toContainText(reason, { timeout: 30_000 });
    await expect(prRow).toContainText("Review requested");
    const links = prRow.getByRole("link", { name: /#2[12]$/ });
    await expect(links).toHaveCount(2);
    await assertNoDocumentHorizontalOverflow(testPage, "Today reviews and failures");
    for (const id of ["pr-attention-row", "failed-inbox-row"]) {
      await checkAccessibility(
        testPage,
        `[data-testid="today-needs-you-list"] [data-testid="${id}"]`,
      );
    }
    if (isMobile) {
      for (const link of await links.all())
        expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(
        await failure.getByText(reason).evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
    await choose(prRow.getByRole("link", { name: "Open task" }), isMobile);
    const panel = testPage.getByTestId("task-conversation-panel");
    await expect(panel).toBeVisible();
    await expect(testPage).toHaveURL(/\/$/);
    await choose(
      panel.getByTestId(isMobile ? "task-thread-view-toggle" : "task-thread-tab-details"),
      isMobile,
    );
    await expect(testPage.getByTestId("task-thread")).toBeVisible();
    const chip = panel.getByTestId("pr-status-chip");
    await expect(chip).toHaveAttribute("data-pr-count", "2");
    if (isMobile) {
      const box = await chip.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    }
    await testPage.goto("/");
    await expect(prRow).toBeVisible();
    await apiClient.mockGitHubAddPRs(review.prFixtures.map((pr) => ({ ...pr, state: "closed" })));
    await refreshAndWaitForInboxPRAttention(
      apiClient,
      seedData.workspaceId,
      (page) => !page.tasks.some((entry) => entry.task_id === review.id),
      "Closing both reviews should clear attention",
    );
    await expect(prRow).toHaveCount(0);
    await choose(failure.getByTestId("failed-inbox-open-task"), isMobile);
    await expect(panel).toBeVisible();
    await choose(
      panel.getByTestId(isMobile ? "task-thread-view-toggle" : "task-thread-tab-details"),
      isMobile,
    );
    await expect(testPage.getByTestId("task-thread-outcome")).toHaveAttribute(
      "data-state",
      "failed",
    );
  });
}

test("Today omits disabled Inbox status and keeps blocked tasks", async ({
  testPage,
  backend,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90000);
  await backend.restart({ KANDEV_FEATURES_NEEDS_YOU_INBOX: "false" });
  try {
    await testPage.goto("/");
    const section = testPage.getByTestId("today-group-needs-you");
    await expect(section).toContainText("Nothing needs you right now.");
    await expect(testPage.getByTestId("today-inbox-link")).toHaveCount(0);
    await expect(section.getByTestId("pr-attention-status")).toHaveCount(0);
    await apiClient.seedTask(seedData.workspaceId, "Waiting for input", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      state: "BLOCKED",
    });
    await testPage.reload();
    await expect(section).toContainText("Waiting for input");
    await expect(section.getByTestId("pr-attention-status")).toHaveCount(0);
    await expect(testPage.getByTestId("today-toggle-needs-you")).toContainText("1");
  } finally {
    await backend.restart();
  }
});
test("Today suppresses the empty message until a failed PR read recovers", async ({ testPage }) => {
  const url = "**/github/inbox-attention?*";
  await testPage.route(url, (route) =>
    route.fulfill({ status: 503, json: { error: "unavailable" } }),
  );
  await testPage.goto("/");
  const section = testPage.getByTestId("today-group-needs-you");
  const status = section.getByTestId("pr-attention-status");
  await expect(status).toHaveAttribute("data-read-status", "error");
  await expect(section).not.toContainText("Nothing needs you right now.");
  await expect(testPage.getByTestId("today-toggle-needs-you")).toContainText("!");
  await testPage.unroute(url);
  await status.getByRole("button", { name: "Retry" }).click();
  await expect(section).toContainText("Nothing needs you right now.");
  await expect(status).toHaveCount(0);
});
