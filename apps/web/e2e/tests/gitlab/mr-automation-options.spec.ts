import { test, expect } from "../../fixtures/test-base";
import { seedGitLabReview, GITLAB_HOST, GITLAB_PROJECT } from "../../helpers/gitlab";
import type { ApiClient } from "../../helpers/api-client";
import type { SeedData } from "../../fixtures/test-base";

const MR_IID = 210;

async function seedTaskWithLinkedMR(apiClient: ApiClient, seedData: SeedData, title: string) {
  await seedGitLabReview(apiClient, seedData.workspaceId, MR_IID, "MR automation options MR");
  await apiClient.updateRepository(seedData.repositoryId, {
    provider: "gitlab",
    provider_host: GITLAB_HOST,
    provider_owner: "platform",
    provider_name: "kandev",
  });
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    title,
    seedData.agentProfileId,
    {
      description: "/e2e:simple-message",
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [seedData.repositoryId],
    },
  );
  await apiClient.linkTaskGitLabMR(seedData.workspaceId, {
    task_id: task.id,
    repository_id: seedData.repositoryId,
    mr_url: `${GITLAB_HOST}/${GITLAB_PROJECT}/-/merge_requests/${MR_IID}`,
  });
  return task.id;
}

// Automation controls live in the hover popover for a single linked MR on
// desktop (clicking the topbar button opens the MR detail panel directly —
// see mr-topbar-popover.spec.ts), so reaching them here means hovering.

test.describe("GitLab MR automation section (auto-fix / auto-merge)", () => {
  // AC3 (unknown field / explicit null rejected with 400) is covered at the
  // Go controller level (controller_mr_automation_test.go) — the request
  // helper needed to hit the raw PATCH body from a spec is private, and the
  // ApiClient's typed patch method can't construct an invalid payload.

  test("AC5: a custom prompt override flips using_default_prompt, and resetting restores the default", async ({
    apiClient,
    seedData,
  }) => {
    const taskId = await seedTaskWithLinkedMR(apiClient, seedData, "MR automation prompt override");
    const before = await apiClient.getTaskMRAutomationOptions(taskId);
    const defaultPrompt = before.effective_auto_fix_prompt;

    const withOverride = await apiClient.updateTaskMRAutomationOptions(taskId, {
      auto_fix_prompt_override: "Custom auto-fix instructions for this task",
    });
    expect(withOverride.effective_auto_fix_prompt).toBe(
      "Custom auto-fix instructions for this task",
    );
    expect(withOverride.using_default_prompt).toBe(false);

    const reset = await apiClient.updateTaskMRAutomationOptions(taskId, {
      auto_fix_prompt_override: "",
    });
    expect(reset.effective_auto_fix_prompt).toBe(defaultPrompt);
    expect(reset.using_default_prompt).toBe(true);
  });
});
