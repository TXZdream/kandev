import { test, expect } from "../../fixtures/test-base";
import { KanbanPage } from "../../pages/kanban-page";
import { SessionPage } from "../../pages/session-page";
import { GITLAB_HOST, GITLAB_PROJECT } from "../../helpers/gitlab";
import type { ApiClient } from "../../helpers/api-client";
import type { SeedData } from "../../fixtures/test-base";

/**
 * Seeds one open MR with a successful pipeline and 0/1 approvals
 * (-> awaiting_approval per the chip's state machine). Deliberately does NOT
 * reuse the shared seedGitLabReview helper (e2e/helpers/gitlab.ts): that
 * helper seeds GitLab's raw wording state: "opened", which MRTopbarButton
 * doesn't care about (it renders on mrs.length > 0 regardless of state) but
 * the chip's spec-mandated `state === "open"` exact-equality filter does not
 * match. The mock provider never normalizes "opened" -> "open" (only the
 * real GitLab HTTP client's convertRawMR does that), so a chip-focused test
 * must seed the already-normalized value directly — the same convention
 * mr-task-card-badge.spec.ts's local seedMR helper already uses for the same
 * reason.
 */
async function seedChipMR(apiClient: ApiClient, workspaceId: string, iid: number, title: string) {
  await apiClient.configureGitLab(workspaceId, GITLAB_HOST);
  await apiClient.mockGitLabAddMRs(workspaceId, GITLAB_PROJECT, [mrSeed(iid, title)]);
  await apiClient.mockGitLabAddPipelines(workspaceId, GITLAB_PROJECT, [
    pipelineSeed(iid, "success"),
  ]);
  await apiClient.mockGitLabAddApprovals(workspaceId, GITLAB_PROJECT, iid, [], 1);
}

/** Create a passthrough agent profile, mirroring cli-mode/passthrough-toolbar.spec.ts. */
async function createPassthroughProfile(apiClient: ApiClient, name: string): Promise<string> {
  const { agents } = await apiClient.listAgents();
  if (agents.length === 0) throw new Error("no agents registered in this e2e profile");
  const profile = await apiClient.createAgentProfile(agents[0].id, name, {
    model: "mock-fast",
    auto_approve: true,
    cli_passthrough: true,
  });
  return profile.id;
}

async function linkMR(apiClient: ApiClient, seedData: SeedData, taskId: string, iid: number) {
  await apiClient.linkTaskGitLabMR(seedData.workspaceId, {
    task_id: taskId,
    repository_id: seedData.repositoryId,
    mr_url: `${GITLAB_HOST}/${GITLAB_PROJECT}/-/merge_requests/${iid}`,
  });
}

test.describe("GitLab MR status chip", () => {
  // The switches are per MR, so the response's top-level booleans are an
  // aggregate ("on for every linked MR"). The chip used to read that
  // aggregate, so enabling automation on one of two linked MRs rendered no
  // badge row at all (mr-status-chip-trigger.tsx returns null when both
  // flags are false) while auto-fix was genuinely running on that MR.

  test("renders in the passthrough toolbar's status row for a passthrough session", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);
    const MR_IID = 408;
    await seedChipMR(apiClient, seedData.workspaceId, MR_IID, "Passthrough chip MR");
    await apiClient.updateRepository(seedData.repositoryId, {
      provider: "gitlab",
      provider_host: GITLAB_HOST,
      provider_owner: "platform",
      provider_name: "kandev",
    });
    const profileId = await createPassthroughProfile(apiClient, "MR Chip Passthrough");
    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "MR chip passthrough row",
      profileId,
      {
        description: "initial prompt",
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
      },
    );
    await linkMR(apiClient, seedData, task.id, MR_IID);

    const kanban = new KanbanPage(testPage);
    await kanban.goto();
    const card = kanban.taskCardByTitle("MR chip passthrough row");
    await expect(card).toBeVisible({ timeout: 30_000 });
    await card.click();
    await expect(testPage).toHaveURL(/\/t\//, { timeout: 15_000 });

    const session = new SessionPage(testPage);
    await session.waitForPassthroughLoad(20_000);
    await session.waitForPassthroughLoaded(20_000);

    const chip = session.mrStatusChipInPassthrough();
    await expect(chip).toBeVisible({ timeout: 15_000 });
    await expect(chip).toHaveAttribute("data-mr-iid", String(MR_IID));
  });
});

function mrSeed(iid: number, title: string) {
  const now = new Date().toISOString();
  return {
    id: iid + 10_000,
    iid,
    project_id: 101,
    title,
    url: `${GITLAB_HOST}/${GITLAB_PROJECT}/-/merge_requests/${iid}`,
    web_url: `${GITLAB_HOST}/${GITLAB_PROJECT}/-/merge_requests/${iid}`,
    state: "open",
    head_branch: `feature/${iid}`,
    head_sha: `sha-${iid}`,
    base_branch: "main",
    author_username: "contributor",
    project_namespace: "platform",
    project_path: GITLAB_PROJECT,
    body: "",
    draft: false,
    merge_status: "can_be_merged",
    // Pending approval keeps enabled auto-merge armed without merging the fixture.
    detailed_merge_status: "not_approved",
    has_conflicts: false,
    additions: 1,
    deletions: 1,
    reviewers: [],
    assignees: [],
    created_at: now,
    updated_at: now,
  };
}

function pipelineSeed(iid: number, status: string) {
  return {
    id: iid + 20_000,
    iid: 1,
    status,
    source: "push",
    ref: `feature/${iid}`,
    sha: `sha-${iid}`,
    web_url: `${GITLAB_HOST}/${GITLAB_PROJECT}/-/pipelines/${iid + 20_000}`,
    jobs_total: 2,
    jobs_passing: status === "success" ? 2 : 0,
  };
}
