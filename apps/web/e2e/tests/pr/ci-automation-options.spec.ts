import { test, expect } from "../../fixtures/test-base";
import { SessionPage } from "../../pages/session-page";
import type { ApiClient } from "../../helpers/api-client";
import type { SeedData } from "../../fixtures/test-base";

const OWNER = "acme";
const REPO = "demo";
const PR_NUMBER = 144;
const PR_URL = `https://github.com/${OWNER}/${REPO}/pull/${PR_NUMBER}`;

async function seedTaskWithPR(
  apiClient: ApiClient,
  seedData: SeedData,
  title: string,
  prOverrides: Partial<Parameters<ApiClient["mockGitHubAssociateTaskPR"]>[0]> = {},
  taskDescription = "/e2e:simple-message",
) {
  // The task-mode MCP catalog is derived from the providers attached to the
  // task repository before the agent session starts. Keep this fixture's
  // local checkout paired with the GitHub identity of its linked PR so the
  // bound auto-fix outcome tool is discoverable during the first turn.
  await apiClient.updateRepository(seedData.repositoryId, {
    provider: "github",
    provider_host: "https://github.com",
    provider_owner: OWNER,
    provider_name: REPO,
  });
  await apiClient.mockGitHubReset();
  await apiClient.mockGitHubSetUser("test-user");
  await apiClient.mockGitHubAddRepos(OWNER, [
    { full_name: `${OWNER}/${REPO}`, owner: OWNER, name: REPO },
  ]);
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    title,
    seedData.agentProfileId,
    {
      description: taskDescription,
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [seedData.repositoryId],
    },
  );
  await apiClient.mockGitHubAssociateTaskPR({
    task_id: task.id,
    workspace_id: seedData.workspaceId,
    repository_id: seedData.repositoryId,
    owner: OWNER,
    repo: REPO,
    pr_number: PR_NUMBER,
    pr_url: PR_URL,
    pr_title: "Add CI automation options",
    head_branch: "feat/ci-automation",
    base_branch: "main",
    author_login: "test-user",
    state: "open",
    review_state: "approved",
    review_count: 1,
    checks_state: "failure",
    checks_total: 3,
    checks_passing: 2,
    unresolved_review_threads: 1,
    ...prOverrides,
  });
  return task.id;
}

test.describe("PR CI automation options", () => {
  test("composer tray groups PR event automations in a narrow window", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);
    await testPage.setViewportSize({ width: 820, height: 800 });
    const taskId = await seedTaskWithPR(apiClient, seedData, "CI automation composer tray", {
      checks_state: "pending",
      checks_passing: 0,
      review_state: "pending",
      review_count: 0,
      pending_review_count: 1,
      unresolved_review_threads: 0,
    });
    await apiClient.updateTaskCIAutomationOptions(taskId, {
      auto_fix_enabled: true,
      auto_merge_enabled: true,
      prompt_on_review_requested: true,
      prompt_on_merged: true,
      prompt_on_closed: true,
    });

    await testPage.goto(`/t/${taskId}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();
    const chip = session.prStatusChip();
    await expect(chip).toBeVisible({ timeout: 15_000 });
    await expect(chip.getByTestId("pr-status-auto-fix-chip")).toContainText("Auto-fix 0/10");
    await expect(chip.getByTestId("pr-status-auto-merge-chip")).toHaveText("Auto-merge");
    const prEvents = chip.getByTestId("pr-status-pr-events-chip");
    await expect(prEvents).toHaveText("PR events 3/3");
    await expect(prEvents).toHaveAttribute("data-pr-events-count", "3");
    await expect(chip).toHaveAttribute("aria-label", /Your review is requested/);
    await expect(chip).toHaveAttribute("aria-label", /PR merged/);
    await expect(chip).toHaveAttribute("aria-label", /PR closed without merging/);

    const statusBar = session.activeChat().getByTestId("chat-status-bar");
    await expect(statusBar).toHaveCSS("flex-wrap", "wrap");
    expect(
      await statusBar.evaluate((element) => {
        const bar = element.getBoundingClientRect();
        return Array.from(element.children).every((child) => {
          const rect = child.getBoundingClientRect();
          return rect.left >= bar.left - 1 && rect.right <= bar.right + 1;
        });
      }),
    ).toBe(true);
    expect(
      await chip.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        return hit === element || element.contains(hit);
      }),
    ).toBe(true);
    expect(
      await testPage.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);

    await session.hoverPRChip();
    await expect(session.prChipPopover()).toBeVisible();
  });
});
