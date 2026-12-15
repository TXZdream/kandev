import path from "node:path";
import { test, expect } from "../../fixtures/test-base";
import { watchWs } from "../../helpers/causal-waits";
import { KanbanPage } from "../../pages/kanban-page";
import { SessionPage } from "../../pages/session-page";

test.describe("PR auto-detection", () => {
  /**
   * Tests the full PR auto-detection pipeline: the backend poller detects
   * a PR on GitHub (mock) and associates it with the task -- without
   * manually calling mockGitHubAssociateTaskPR.
   *
   * Detection flow:
   *   Poller (backend, every 30s)
   *     -> reconcileWatches -> EnsurePRWatch (if missing)
   *     -> checkPRWatches -> FindPRByBranch (mock)
   *       -> AssociatePRWithTask -> github.task_pr.updated (WS event)
   *         -> PR icon appears on kanban card
   *
   * Prerequisites for detection to work:
   *   - Repository has provider=github with owner/name set
   *   - TaskRepository has checkout_branch set
   *   - Mock GitHub has a PR matching the checkout branch
   *   - Agent has started (creates PR watch via ensureSessionPRWatch)
   */
  test("detects PR automatically via backend poller", async ({
    testPage,
    apiClient,
    seedData,
    backend,
  }) => {
    test.setTimeout(180_000);

    // --- Seed workflow: Inbox -> Working (auto_start -> Done) -> Done ---
    const workflow = await apiClient.createWorkflow(
      seedData.workspaceId,
      "PR Auto-Detection Workflow",
    );

    const inboxStep = await apiClient.createWorkflowStep(workflow.id, "Inbox", 0);
    const workingStep = await apiClient.createWorkflowStep(workflow.id, "Working", 1);
    const doneStep = await apiClient.createWorkflowStep(workflow.id, "Done", 2);

    await apiClient.updateWorkflowStep(workingStep.id, {
      prompt: 'e2e:message("done")\n{{task_prompt}}',
      events: {
        on_enter: [{ type: "auto_start_agent" }],
        on_turn_complete: [{ type: "move_to_step", config: { step_id: doneStep.id } }],
      },
    });

    await apiClient.saveUserSettings({
      workspace_id: seedData.workspaceId,
      workflow_filter_id: workflow.id,
      enable_preview_on_click: false,
    });

    // --- Create repository with GitHub provider info ---
    const repoDir = path.join(backend.tmpDir, "repos", "e2e-repo");
    const githubRepo = await apiClient.createRepository(seedData.workspaceId, repoDir, "main", {
      name: "GitHub Test Repo",
      provider: "github",
      provider_owner: "testorg",
      provider_name: "testrepo",
    });

    // --- Setup mock GitHub ---
    await apiClient.mockGitHubReset();
    await apiClient.mockGitHubSetUser("test-user");

    // --- Create task with checkout_branch set ---
    const task = await apiClient.createTask(seedData.workspaceId, "Auto-Detect PR Task", {
      workflow_id: workflow.id,
      workflow_step_id: inboxStep.id,
      agent_profile_id: seedData.agentProfileId,
      repositories: [
        {
          repository_id: githubRepo.id,
          checkout_branch: "main",
        },
      ],
    });

    // Attach before navigation so this can observe the workspace event stream.
    const gateway = watchWs(testPage);

    // Navigate to kanban BEFORE moving tasks so the WebSocket is subscribed
    const kanban = new KanbanPage(testPage);
    await kanban.goto();

    // Move task to Working -> auto_start -> mock agent completes -> Done
    // This creates a PR watch via ensureSessionPRWatch during task start
    await apiClient.moveTask(task.id, workflow.id, workingStep.id);

    await expect(kanban.taskCardInColumn("Auto-Detect PR Task", doneStep.id)).toBeVisible({
      timeout: 45_000,
    });

    // --- Add PR to mock GitHub AFTER task completion ---
    const prUpdated = gateway.waitForEvent("github.task_pr.updated", {
      timeout: 120_000,
      where: (payload) => payload.task_id === task.id && payload.pr_number === 99,
    });
    await apiClient.mockGitHubAddPRs([
      {
        number: 99,
        title: "Agent-created PR",
        state: "open",
        head_branch: "main",
        base_branch: "develop",
        author_login: "test-user",
        repo_owner: "testorg",
        repo_name: "testrepo",
        additions: 30,
        deletions: 5,
      },
    ]);

    // The backend poller discovers the PR and publishes the persisted task-PR update.
    await prUpdated;
    await expect
      .poll(async () => (await apiClient.listTaskPRs(task.id)).some((pr) => pr.pr_number === 99), {
        timeout: 10_000,
        message: "Waiting for the detected PR association to be readable",
      })
      .toBe(true);

    // --- Open the task after detection and verify the session surface ---
    await kanban.taskCardInColumn("Auto-Detect PR Task", doneStep.id).click();
    await expect(testPage).toHaveURL(/\/[st]\//, { timeout: 15_000 });

    const session = new SessionPage(testPage);
    await session.waitForLoad();
    await expect(session.threadPRChip()).toBeVisible({ timeout: 15_000 });
    await expect(session.threadPRChip()).toHaveAttribute("data-pr-number", "99");
  });

  test("does not show PR for tasks without a matching PR", async ({
    testPage,
    apiClient,
    seedData,
    backend,
  }) => {
    test.setTimeout(120_000);

    // --- Seed workflow ---
    const workflow = await apiClient.createWorkflow(seedData.workspaceId, "PR Negative Workflow");

    const inboxStep = await apiClient.createWorkflowStep(workflow.id, "Inbox", 0);
    const workingStep = await apiClient.createWorkflowStep(workflow.id, "Working", 1);
    const doneStep = await apiClient.createWorkflowStep(workflow.id, "Done", 2);

    await apiClient.updateWorkflowStep(workingStep.id, {
      prompt: 'e2e:message("done")\n{{task_prompt}}',
      events: {
        on_enter: [{ type: "auto_start_agent" }],
        on_turn_complete: [{ type: "move_to_step", config: { step_id: doneStep.id } }],
      },
    });

    await apiClient.saveUserSettings({
      workspace_id: seedData.workspaceId,
      workflow_filter_id: workflow.id,
      enable_preview_on_click: false,
    });

    const repoDir = path.join(backend.tmpDir, "repos", "e2e-repo");
    const githubRepo = await apiClient.createRepository(seedData.workspaceId, repoDir, "main", {
      name: "GitHub No-PR Repo",
      provider: "github",
      provider_owner: "testorg",
      provider_name: "testrepo",
    });

    await apiClient.mockGitHubReset();
    await apiClient.mockGitHubSetUser("test-user");
    // No PRs added to mock GitHub -- backend poller should find nothing

    const task = await apiClient.createTask(seedData.workspaceId, "No PR Task", {
      workflow_id: workflow.id,
      workflow_step_id: inboxStep.id,
      agent_profile_id: seedData.agentProfileId,
      repositories: [
        {
          repository_id: githubRepo.id,
          checkout_branch: "main",
        },
      ],
    });

    const kanban = new KanbanPage(testPage);
    await kanban.goto();
    await apiClient.moveTask(task.id, workflow.id, workingStep.id);
    await expect(kanban.taskCardInColumn("No PR Task", doneStep.id)).toBeVisible({
      timeout: 45_000,
    });

    // Open the session
    await kanban.taskCardInColumn("No PR Task", doneStep.id).click();
    await expect(testPage).toHaveURL(/\/[st]\//, { timeout: 15_000 });

    const session = new SessionPage(testPage);
    await session.waitForLoad();

    // Verify no PR button
    await expect(session.threadPRChip()).not.toBeVisible({ timeout: 10_000 });
  });

  /**
   * Verifies the sync-before-delete bug fix: when a PR is merged on GitHub,
   * the backend poller syncs the merged state to the TaskPR record before
   * deleting the watch. The PR icon on the kanban card should update to
   * show the merged state.
   */
  test("updates PR status to merged", async ({ testPage, apiClient, seedData, backend }) => {
    test.setTimeout(180_000);

    // --- Seed workflow: Inbox -> Working (auto_start -> Done) -> Done ---
    const workflow = await apiClient.createWorkflow(
      seedData.workspaceId,
      "PR Merged Status Workflow",
    );

    const inboxStep = await apiClient.createWorkflowStep(workflow.id, "Inbox", 0);
    const workingStep = await apiClient.createWorkflowStep(workflow.id, "Working", 1);
    const doneStep = await apiClient.createWorkflowStep(workflow.id, "Done", 2);

    await apiClient.updateWorkflowStep(workingStep.id, {
      prompt: 'e2e:message("done")\n{{task_prompt}}',
      events: {
        on_enter: [{ type: "auto_start_agent" }],
        on_turn_complete: [{ type: "move_to_step", config: { step_id: doneStep.id } }],
      },
    });

    await apiClient.saveUserSettings({
      workspace_id: seedData.workspaceId,
      workflow_filter_id: workflow.id,
      enable_preview_on_click: false,
    });

    // --- Create repository with GitHub provider info ---
    const repoDir = path.join(backend.tmpDir, "repos", "e2e-repo");
    const githubRepo = await apiClient.createRepository(seedData.workspaceId, repoDir, "main", {
      name: "GitHub Merged PR Repo",
      provider: "github",
      provider_owner: "testorg",
      provider_name: "testrepo",
    });

    // --- Setup mock GitHub ---
    await apiClient.mockGitHubReset();
    await apiClient.mockGitHubSetUser("test-user");

    // --- Create task with checkout_branch ---
    const task = await apiClient.createTask(seedData.workspaceId, "Merged PR Task", {
      workflow_id: workflow.id,
      workflow_step_id: inboxStep.id,
      agent_profile_id: seedData.agentProfileId,
      repositories: [
        {
          repository_id: githubRepo.id,
          checkout_branch: "main",
        },
      ],
    });

    // This test covers merged-status synchronization. Seed the existing PR
    // association directly so branch discovery timing does not gate it.
    await apiClient.mockGitHubAssociateTaskPR({
      task_id: task.id,
      workspace_id: seedData.workspaceId,
      repository_id: githubRepo.id,
      owner: "testorg",
      repo: "testrepo",
      pr_number: 101,
      pr_url: "https://github.com/testorg/testrepo/pull/101",
      pr_title: "Feature branch PR",
      head_branch: "main",
      base_branch: "develop",
      author_login: "test-user",
      state: "open",
      additions: 20,
      deletions: 3,
    });

    // Navigate to kanban and subscribe to WS events
    const kanban = new KanbanPage(testPage);
    await kanban.goto();

    // Move task to Working -> auto_start -> mock agent completes -> Done
    await apiClient.moveTask(task.id, workflow.id, workingStep.id);

    await expect(kanban.taskCardInColumn("Merged PR Task", doneStep.id)).toBeVisible({
      timeout: 45_000,
    });

    // --- Open the task and confirm its existing PR association ---
    await kanban.taskCardInColumn("Merged PR Task", doneStep.id).click();
    await expect(testPage).toHaveURL(/\/[st]\//, { timeout: 15_000 });

    const session = new SessionPage(testPage);
    await session.waitForLoad();

    await expect(session.threadPRChip()).toBeVisible({ timeout: 15_000 });
    await expect(session.threadPRChip()).toHaveAttribute("data-pr-number", "101");

    // --- Update mock PR to MERGED state ---
    await apiClient.mockGitHubAddPRs([
      {
        number: 101,
        title: "Feature branch PR",
        state: "merged",
        head_branch: "main",
        base_branch: "develop",
        author_login: "test-user",
        repo_owner: "testorg",
        repo_name: "testrepo",
        additions: 20,
        deletions: 3,
        merged_at: "2026-03-30T12:00:00Z",
      },
    ]);

    // --- Verify the Task Thread header shows the merged PR ---
    // The backend poller syncs the merged state and broadcasts it over WS; the
    // header then swaps the CI chip for the PR's settled state icon.
    await expect(
      testPage.getByTestId("task-thread-header").getByTestId(`pr-task-icon-${task.id}`),
    ).toHaveAttribute("data-pr-state", "merged", { timeout: 90_000 });
  });
});
