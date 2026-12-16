import type { Page, Locator } from "@playwright/test";
import { test, expect } from "../../fixtures/test-base";
import { GITLAB_PROJECT } from "../../helpers/gitlab";
import { waitForAgentMessage } from "../../helpers/session";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

test("creates a draft through the runtime and opens the linked MR from the thread", async ({
  apiClient,
  backend,
  testPage,
  seedData,
  isMobile,
}) => {
  test.setTimeout(150_000);
  const host = backend.baseUrl;
  await apiClient.configureGitLab(seedData.workspaceId, host);
  await apiClient.configureGitLabRepositoryRemote(
    seedData.repositoryId,
    `${host}/${GITLAB_PROJECT}.git`,
  );
  await apiClient.updateRepository(seedData.repositoryId, {
    provider: "gitlab",
    provider_host: host,
    provider_owner: "platform",
    provider_name: "kandev",
    pull_before_worktree: false,
  });
  const workflow = await apiClient.createWorkflow(seedData.workspaceId, "Delivery");
  const working = await apiClient.createWorkflowStep(workflow.id, "Prepare", 0, {
    is_start_step: true,
  });
  const delivered = await apiClient.createWorkflowStep(workflow.id, "Delivered", 1, {
    complete_task_on_enter: true,
  });
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    "Deliver a draft for review",
    seedData.agentProfileId,
    {
      description: "/e2e:diff-update-setup",
      workflow_id: workflow.id,
      workflow_step_id: working.id,
      repository_ids: [seedData.repositoryId],
      executor_profile_id: seedData.worktreeExecutorProfileId,
    },
  );
  if (!task.session_id) throw new Error("Missing delivery session");
  await waitForAgentMessage(apiClient, task.session_id, "diff-update-setup complete", 45_000);
  await testPage.goto(`/t/${task.id}`);
  const thread = testPage.getByTestId("task-thread");
  const chip = thread.getByTestId("task-thread-header").getByTestId("mr-status-chip");
  await expect(thread).toBeVisible();
  await expect(chip).toHaveCount(0);
  const result = await apiClient.wsRequest<{
    success: boolean;
    provider: string;
    pr_url: string;
    error?: string;
  }>(
    "worktree.create_pr",
    {
      session_id: task.session_id,
      title: "Deliver the release notes",
      body: "Ready for a copy review.",
      base_branch: "main",
      draft: true,
    },
    60_000,
  );
  expect(result.success, result.error).toBe(true);
  expect(result.provider).toBe("gitlab");
  const url = new URL(result.pr_url);
  expect(url.origin).toBe(host);
  expect(url.pathname).toMatch(new RegExp(`^/${GITLAB_PROJECT}/-/merge_requests/\\d+$`));
  const iid = url.pathname.split("/").at(-1)!;
  expect((await apiClient.getGitLabPushRecord(seedData.repositoryId)).args).toBe(
    "push --set-upstream origin HEAD",
  );
  await expect(chip).toHaveAttribute("data-mr-iid", iid, { timeout: 60_000 });
  await finishDelivery(testPage, thread, delivered.id, isMobile);
  await expect(thread.getByTestId("task-thread-outcome")).toHaveAttribute("data-state", "done");
  await thread.getByTestId("task-thread-back").click();
  await testPage.getByTestId("today-toggle-done").click();
  const done = testPage.getByTestId("today-group-done").locator(`[data-task-id="${task.id}"]`);
  await expect(done).toBeVisible();
  await done.click();
  await expect(testPage).toHaveURL(new RegExp(`/t/${task.id}`));
  await testPage.reload();
  await expect(chip).toHaveAttribute("data-mr-iid", iid, { timeout: 30_000 });
  await expect(chip).toHaveAttribute("aria-label", /draft/i);
  if (isMobile) await chip.tap();
  else await chip.click();
  const link = testPage.getByTestId("mr-popover-open-in-gitlab");
  await expect(link).toHaveAttribute("href", result.pr_url);
  await assertNoDocumentHorizontalOverflow(testPage, "Linked merge request");
  if (isMobile)
    for (const control of [chip, link]) {
      const box = await control.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    }
  await testPage
    .context()
    .route(result.pr_url, (route) =>
      route.fulfill({ contentType: "text/plain", body: "Local GitLab review" }),
    );
  const opened = testPage.waitForEvent("popup");
  if (isMobile) await link.tap();
  else await link.click();
  const review = await opened;
  await expect(review).toHaveURL(result.pr_url);
  await expect(review.locator("body")).toContainText("Local GitLab review");
  await review.close();
  await expect(thread).toBeVisible();
});

async function finishDelivery(testPage: Page, thread: Locator, stepId: string, isMobile: boolean) {
  const stage = thread.getByTestId(
    isMobile ? "workflow-stepper-minimal" : "workflow-step-Delivered",
  );
  if (isMobile) await stage.tap();
  else await stage.hover();
  const move = testPage.getByTestId(
    isMobile ? `workflow-step-disclosure-move-${stepId}` : "workflow-step-move-here",
  );
  await expect(move).toBeVisible();
  if (isMobile) {
    for (const action of [stage, move]) {
      const box = await action.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    }
    await move.tap();
  } else await move.click();
}
