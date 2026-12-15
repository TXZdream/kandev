import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";
import { waitForAgentMessage } from "../../helpers/session";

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
  const scan = await new AxeBuilder({ page })
    .include(`[data-testid="${region}"] [data-testid="confirmation-card"]`)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(scan.violations).toEqual([]);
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
