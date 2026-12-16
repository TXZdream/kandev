import { waitForHttp } from "../../helpers/causal-waits";
import {
  createTaskCanvas,
  enableCanvasFeature,
  publishTaskCanvas,
  waitForSessionWorkspace,
  writeCanvasSource,
  removeCanvasSource,
  listCanvasReleases,
} from "../canvas/canvas-fixture";
import type { ApiClient } from "../../helpers/api-client";
import { seedLinearWatcher } from "../integrations/watcher-delete-confirmation-flow";
import { GITLAB_HOST, GITLAB_PROJECT, gitLabMR } from "../../helpers/gitlab";
import { appendFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";
import { test, expect } from "../../fixtures/test-base";
import { waitForAgentMessage, waitForSessionDone } from "../../helpers/session";

test("a task agent edits a workflow and the thread restores its Undo after reload", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const workflow = await apiClient.createWorkflow(seedData.workspaceId, "Thread receipt");
  const args = { workflow_id: workflow.id, name: "Verify on device", position: 0 };
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    "Add a verification stage",
    seedData.agentProfileId,
    {
      description: [
        `e2e:mcp:kandev-configuration:create_workflow_step_kandev(${JSON.stringify(args)})`,
        'e2e:message("Stage request finished")',
      ].join("\n"),
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [seedData.repositoryId],
    },
  );
  await waitForAgentMessage(apiClient, task.session_id!, "Stage request finished", 30_000);
  const steps = async () =>
    (await apiClient.listWorkflowSteps(workflow.id)).steps.map((step) => step.name);
  expect(await steps()).toContain(args.name);
  await testPage.goto("/today/changes");
  const row = testPage.getByTestId("change-history-row").filter({ hasText: args.name });
  await row.getByRole("link").click();
  await expect(testPage).toHaveURL(new RegExp(`/t/${task.id}.*sessionId=${task.session_id}`));
  const receipt = testPage
    .getByTestId("task-thread")
    .getByTestId("change-receipt")
    .filter({ hasText: args.name });
  await expect(receipt).toHaveAttribute("data-status", "applied");
  await testPage.reload();
  await receipt.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(receipt).toHaveAttribute("data-status", "undone");
  expect(await steps()).not.toContain(args.name);
  await testPage.reload();
  await expect(receipt).toHaveAttribute("data-status", "undone");
});

test("task edits show their previous values and guard later edits", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const options = { workflow_id: seedData.workflowId, workflow_step_id: seedData.startStepId };
  const subject = await apiClient.createTask(seedData.workspaceId, "Initial title", options);
  const edit = (title: string) =>
    `e2e:mcp:kandev:update_task_kandev(${JSON.stringify({ task_id: subject.id, title })})`;
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    "Rename a related task",
    seedData.agentProfileId,
    {
      ...options,
      repository_ids: [seedData.repositoryId],
      description: [
        edit("Intermediate title"),
        edit("Final title"),
        'e2e:message("Edits finished")',
      ].join("\n"),
    },
  );
  await waitForAgentMessage(apiClient, task.session_id!, "Edits finished", 30_000);
  await testPage.goto(`/t/${task.id}`);
  const receipts = testPage.getByTestId("task-thread").getByTestId("change-receipt");
  const first = receipts.filter({ hasText: "Initial title" });
  const last = receipts
    .filter({ hasText: "Updated Final title" })
    .filter({ hasNotText: "Initial title" });
  const undo = { name: "Undo", exact: true };
  await first.getByRole("button", undo).click();
  await expect(first.getByRole("status")).toContainText("Final title");
  const title = async () =>
    (await apiClient.listTasks(seedData.workspaceId)).tasks.find((t) => t.id === subject.id)?.title;
  expect(await title()).toBe("Final title");
  await last.getByRole("button", undo).click();
  await expect(last).toHaveAttribute("data-status", "undone");
  expect(await title()).toBe("Intermediate title");
  await testPage.reload();
  await first.getByRole("button", undo).click();
  await expect(receipts.filter({ hasText: "Intermediate title" }).first()).toHaveAttribute(
    "data-status",
    "undone",
  );
  expect(await title()).toBe("Initial title");
});

test("source access waits for a decision in the task thread", async ({
  backend,
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const folder = mkdtempSync(join(backend.tmpDir, "thread-docs-"));
  const args = { sources: [{ kind: "folder", local_path: folder, display_name: "Manuals" }] };
  const branch = {
    repository_id: seedData.repositoryId,
    base_branch: "main",
    checkout_branch: "feature/manuals",
  };
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    "Review manuals",
    seedData.agentProfileId,
    {
      description: [
        `e2e:mcp:kandev:add_workspace_sources_kandev(${JSON.stringify(args)})`,
        `e2e:mcp:kandev:add_branch_to_task_kandev(${JSON.stringify(branch)})`,
        'e2e:message("Source requests finished")',
      ].join("\n"),
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      executor_profile_id: seedData.worktreeExecutorProfileId,
      repository_ids: [seedData.repositoryId],
    },
  );
  await waitForAgentMessage(apiClient, task.session_id!, "Source requests finished", 30_000);
  await waitForSessionDone(apiClient, task.id, task.session_id!, "wait for source request", 30_000);
  const before = await apiClient.getTask(task.id);
  expect(before.workspace_folders ?? []).toHaveLength(0);
  expect(before.repositories).toHaveLength(1);
  await testPage.goto(`/t/${task.id}`);
  const cards = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
  const worktree = cards.filter({ hasText: "Attach a branch worktree" });
  await expect(worktree).toContainText(branch.checkout_branch);
  await assertNoDocumentHorizontalOverflow(testPage);
  await worktree.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(worktree).toHaveCount(0);
  await testPage.reload();
  const source = cards.filter({ hasText: "Attach workspace sources" });
  await expect(source).toContainText(folder);
  await expect(source).toContainText("Manuals");
  await expect(source).toContainText("The agent can read");
  const confirmed = testPage.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes(`/workspaces/${seedData.workspaceId}/holds/`) &&
      response.url().endsWith("/confirm"),
  );
  await source.getByTestId("hold-confirm").click();
  expect(await (await confirmed).json()).toMatchObject({ hold: { status: "confirmed" } });
  expect((await apiClient.getTask(task.id)).workspace_folders?.map((f) => f.display_name)).toEqual([
    "Manuals",
  ]);
  expect((await apiClient.getTask(task.id)).repositories).toHaveLength(1);
});

test("review replacement keeps the old MR until the user confirms", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const { workspaceId, repositoryId, agentProfileId } = seedData;
  await apiClient.configureGitLab(workspaceId, GITLAB_HOST);
  await apiClient.updateRepository(repositoryId, {
    provider: "gitlab",
    provider_host: GITLAB_HOST,
    provider_owner: "platform",
    provider_name: "kandev",
    pull_before_worktree: false,
  });
  await apiClient.mockGitLabAddMRs(workspaceId, GITLAB_PROJECT, [
    gitLabMR(41, "Original review", { state: "open", head_branch: "first" }),
    gitLabMR(42, "Updated review", { state: "open", head_branch: "second" }),
  ]);
  const options = {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
    repository_ids: [repositoryId],
  };
  const target = await apiClient.createTask(workspaceId, "Review delivery", options);
  await apiClient.linkTaskGitLabMR(workspaceId, {
    task_id: target.id,
    repository_id: repositoryId,
    mr_url: `${GITLAB_HOST}/${GITLAB_PROJECT}/-/merge_requests/41`,
  });
  const args = {
    operation: "replace",
    task_id: target.id,
    provider: "gitlab",
    repository_id: repositoryId,
    number: 42,
    old_provider: "gitlab",
    old_repository_id: repositoryId,
    old_number: 41,
  };
  const requestReviewChange = async (change: Record<string, unknown>) => {
    const caller = await apiClient.createTaskWithAgent(
      workspaceId,
      "Update review link",
      agentProfileId,
      {
        ...options,
        description: [
          `e2e:mcp:kandev:manage_task_change_request_kandev(${JSON.stringify(change)})`,
          'e2e:message("Review request finished")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, caller.session_id!, "Review request finished", 30_000);

    return caller.id;
  };
  const callerID = await requestReviewChange(args);
  await testPage.goto(`/t/${target.id}`);
  const chip = testPage.getByTestId("task-thread-header").getByTestId("mr-status-chip");
  await expect(chip).toHaveAttribute("data-mr-iid", "41");
  await testPage.goto(`/t/${callerID}`);
  const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
  await expect(card).toContainText("Replace the task’s review link");
  await expect(card).toContainText("Review delivery");
  await expect(card).toContainText("Current GitLab !41");
  await expect(card).toContainText(/Replacement .*GitLab !42/);
  await assertNoDocumentHorizontalOverflow(testPage);
  await card.getByTestId("hold-confirm").click();
  await expect(card).toHaveCount(0);
  await testPage.goto(`/t/${target.id}`);
  await expect(chip).toHaveAttribute("data-mr-iid", "42");
  const unlinkID = await requestReviewChange({
    operation: "unlink",
    task_id: target.id,
    provider: "gitlab",
    repository_id: repositoryId,
    number: 42,
  });
  await testPage.goto(`/t/${unlinkID}`);
  await expect(card).toContainText("Unlink a review from the task");
  await apiClient.updateTaskTitle(target.id, "Renamed delivery");
  await card.getByTestId("hold-confirm").click();
  await expect(testPage.getByText(/Could not change the review link/).first()).toBeVisible();
  await testPage.goto(`/t/${target.id}`);
  await expect(chip).toHaveAttribute("data-mr-iid", "42");
});

test("dependency receipts undo one edge at a time and identify a newer change", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const options = { workflow_id: seedData.workflowId, workflow_step_id: seedData.startStepId };
  const review = await apiClient.createTask(seedData.workspaceId, "Copy review", options);
  const approval = await apiClient.createTask(seedData.workspaceId, "Legal approval", options);
  const args = JSON.stringify({ depends_on_task_id: review.id });
  const add = `e2e:mcp:kandev:add_task_dependency_kandev(${args})`;
  const remove = `e2e:mcp:kandev:remove_task_dependency_kandev(${args})`;
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    "Publish notes",
    seedData.agentProfileId,
    {
      ...options,
      repository_ids: [seedData.repositoryId],
      description: [add, add, remove, remove, 'e2e:message("Dependencies updated")'].join("\n"),
    },
  );
  await waitForAgentMessage(apiClient, task.session_id!, "Dependencies updated", 30_000);
  const dependencies = async () =>
    (await apiClient.getTaskDependencies(task.id)).depends_on?.map((row) => row.id).sort() ?? [];
  expect(await dependencies()).toEqual([]);
  await apiClient.addTaskDependency(task.id, approval.id);
  await testPage.goto(`/t/${task.id}`);
  const receipts = testPage.getByTestId("task-thread").getByTestId("change-receipt");
  await expect(receipts).toHaveCount(2, { timeout: 15_000 });
  const added = receipts.filter({ hasText: "Publish notes now depends on Copy review" });
  const removed = receipts.filter({
    hasText: "Publish notes no longer depends on Copy review",
    hasNotText: "Publish notes now depends on Copy review",
  });
  const undo = { name: "Undo", exact: true };
  await added.getByRole("button", undo).click();
  await expect(added.getByRole("status")).toContainText("no longer depends on Copy review");
  await removed.getByRole("button", undo).click();
  await expect(removed).toHaveAttribute("data-status", "undone");
  expect(await dependencies()).toEqual([review.id, approval.id].sort());
  await testPage.reload();
  await added.getByRole("button", undo).click();
  await expect(added).toHaveAttribute("data-status", "undone");
  expect(await dependencies()).toEqual([approval.id]);
  await assertNoDocumentHorizontalOverflow(testPage);
});

test("shared prompt approval covers both tools and rejects a stale edit", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(120_000);
  const name = "release-policy-" + seedData.workspaceId;
  const saved = async () => (await apiClient.listPrompts()).prompts.find((p) => p.name === name);
  const request = async (tool: string, args: Record<string, unknown>) => {
    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Prepare shared guidance",
      seedData.agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:${tool}(${JSON.stringify(args)})`,
          'e2e:message("Prompt request finished")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Prompt request finished", 30_000);
    await testPage.goto(`/t/${task.id}`);
    const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
    await expect(card).toContainText(name);
    await expect(card).toContainText("across workspaces");
    await expect(card).not.toContainText("Private instructions");
    return card;
  };
  try {
    const create = await request("create_shared_prompt_kandev", {
      name,
      content: "Private instructions for publishing",
    });
    await expect(create).toContainText("Create a shared prompt");
    expect(await saved()).toBeUndefined();
    await create.getByTestId("hold-confirm").click();
    await expect
      .poll(async () => (await saved())?.content)
      .toBe("Private instructions for publishing");
    const prompt = await saved();
    if (!prompt) throw new Error("Missing confirmed prompt");
    const patch = {
      target: { resource_type: "prompt", resource_id: prompt.id },
      changes: { content: "Private instructions for release" },
    };
    const stale = await request("update_settings_kandev", patch);
    await expect(stale).toContainText("Edit a shared prompt");
    await apiClient.updatePrompt(prompt.id, { content: "Manual revision" });
    await stale.getByTestId("hold-confirm").click();
    await expect(
      testPage.getByText(/The action failed. Check the conversation/).first(),
    ).toBeVisible();
    expect((await saved())?.content).toBe("Manual revision");
    const fresh = await request("update_settings_kandev", patch);
    await testPage.reload();
    await fresh.getByTestId("hold-confirm").click();
    await expect.poll(async () => (await saved())?.content).toBe(patch.changes.content);
    await assertNoDocumentHorizontalOverflow(testPage);
  } finally {
    const current = await saved();
    if (current) await apiClient.deletePrompt(current.id);
  }
});

test("automation and trigger changes wait for approval in the task thread", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(120_000);
  const workspace_id = seedData.workspaceId;
  const name = "Report-" + workspace_id;
  type Rule = {
    id: string;
    name: string;
    enabled: boolean;
    triggers: { id: string; enabled: boolean }[];
  };
  const saved = async () =>
    ((await apiClient.wsRequest<Rule[]>("automation.list", { workspace_id })) ?? []).find(
      (item) => item.name === name,
    );
  const request = async (tool: string, args: Record<string, unknown>) => {
    const task = await apiClient.createTaskWithAgent(
      workspace_id,
      "Prepare reports",
      seedData.agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:${tool}(${JSON.stringify(args)})`,
          'e2e:message("Automation request finished")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Automation request finished", 30_000);
    await testPage.goto(`/t/${task.id}`);
    const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
    await expect(card).toContainText(name);
    await expect(card).toContainText("Enabled triggers");
    await expect(card).not.toContainText("Private instructions");
    return card;
  };
  try {
    const create = await request("create_automation_kandev", {
      workspace_id,
      name,
      agent_profile_id: seedData.agentProfileId,
      task_mode: "automation_run",
      repository_mode: "none",
      prompt: "Private instructions",
      triggers: [{ type: "webhook", enabled: false, config: {} }],
    });
    await expect(create).toContainText("webhook Disabled");
    expect(await saved()).toBeUndefined();
    await create.getByTestId("hold-confirm").click();
    await expect.poll(async () => (await saved())?.enabled).toBe(true);
    const id = (await saved())!.id;
    const current = () => apiClient.wsRequest<Rule>("automation.get", { id });
    const trigger = (await current()).triggers[0];
    expect(trigger.enabled).toBe(false);
    const patch = {
      target: { resource_type: "automation_trigger", workspace_id, resource_id: trigger.id },
      changes: { enabled: true },
    };
    const stale = await request("update_settings_kandev", patch);
    await apiClient.wsRequest("automation.update", { id, description: "Manual revision" });
    await stale.getByTestId("hold-confirm").click();
    await expect(
      testPage.getByText(/The action failed. Check the conversation/).first(),
    ).toBeVisible();
    expect((await current()).triggers[0].enabled).toBe(false);
    const edit = await request("update_settings_kandev", patch);
    await testPage.reload();
    await edit.getByTestId("hold-confirm").click();
    await expect.poll(async () => (await current()).triggers[0].enabled).toBe(true);
    const disable = await request("update_settings_kandev", {
      target: { resource_type: "automation", workspace_id, resource_id: id },
      changes: { enabled: false },
    });
    await expect(disable).toContainText("Disabled");
    expect((await current()).enabled).toBe(true);
    await disable.getByTestId("hold-confirm").click();
    await expect.poll(async () => (await current()).enabled).toBe(false);
    expect(
      (await apiClient.wsRequest("automation.runs.list", { automation_id: id })) ?? [],
    ).toHaveLength(0);
    await assertNoDocumentHorizontalOverflow(testPage);
  } finally {
    const rule = await saved();
    if (rule) await apiClient.wsRequest("automation.delete", { id: rule.id });
  }
});

test("review automation waits for confirmation on the linked MR", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const { workspaceId, repositoryId, agentProfileId } = seedData;
  await apiClient.configureGitLab(workspaceId, GITLAB_HOST);
  await apiClient.updateRepository(repositoryId, {
    provider: "gitlab",
    provider_host: GITLAB_HOST,
    provider_owner: "platform",
    provider_name: "kandev",
    pull_before_worktree: false,
  });
  await apiClient.mockGitLabAddMRs(workspaceId, GITLAB_PROJECT, [
    gitLabMR(53, "Check delivery", { state: "open", head_branch: "review-automation" }),
  ]);
  const task = await apiClient.createTaskWithAgent(workspaceId, "Review settings", agentProfileId, {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
    repository_ids: [repositoryId],
    description: 'e2e:message("Review ready")',
  });
  const session = task.session_id!;
  await waitForAgentMessage(apiClient, session, "Review ready", 30_000);
  await waitForSessionDone(apiClient, task.id, session, "wait for review setup", 30_000);
  await apiClient.linkTaskGitLabMR(workspaceId, {
    task_id: task.id,
    repository_id: repositoryId,
    mr_url: `${GITLAB_HOST}/${GITLAB_PROJECT}/-/merge_requests/53`,
  });
  const args = {
    target: { scope: "association", provider: "gitlab", repository_id: repositoryId, number: 53 },
    patch: { auto_merge_enabled: false, auto_fix_enabled: true },
  };
  await apiClient.addUserMessage(
    task.id,
    session,
    [
      `e2e:mcp:kandev:update_task_change_request_automation_kandev(${JSON.stringify(args)})`,
      'e2e:message("Review options requested")',
    ].join("\n"),
  );
  await waitForAgentMessage(apiClient, session, "Review options requested", 30_000);
  await testPage.goto(`/t/${task.id}`);
  const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
  await expect(card).toContainText("GitLab !53");
  await expect(card).toContainText("Auto-merge Disabled");
  await expect(card).toContainText("Auto-fix Enabled");
  const options = () => apiClient.getTaskMRAutomationOptions(task.id);
  expect((await options()).auto_fix_enabled).toBe(false);
  await assertNoDocumentHorizontalOverflow(testPage);
  await testPage.reload();
  await card.getByTestId("hold-confirm").click();
  await expect.poll(async () => (await options()).auto_fix_enabled).toBe(true);
  expect((await options()).auto_merge_enabled).toBe(false);
});

test("workflow creation and import only add the displayed names", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const workspace_id = seedData.workspaceId;
  const name = "Release " + workspace_id;
  const next = "Archive " + workspace_id;
  const workflows = async () =>
    (await apiClient.listWorkflows(workspace_id)).workflows.filter(
      (w) => w.name === name || w.name === next,
    );
  const request = async (tool: string, args: Record<string, unknown>) => {
    const task = await apiClient.createTaskWithAgent(
      workspace_id,
      "Prepare delivery",
      seedData.agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:${tool}(${JSON.stringify(args)})`,
          'e2e:message("Workflow request finished")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Workflow request finished", 30_000);
    await testPage.goto(`/t/${task.id}`);
    const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
    await expect(card).toContainText(name);
    await expect(card).not.toContainText("Private notes");
    return card;
  };
  try {
    const create = await request("create_workflow_kandev", {
      workspace_id,
      name,
      description: "Private notes",
    });
    expect(await workflows()).toHaveLength(0);
    await create.getByTestId("hold-confirm").click();
    await expect.poll(async () => (await workflows()).length).toBe(1);
    const document = JSON.stringify({
      type: "kandev_workflow",
      version: 1,
      workflows: [name, next].map((title) => ({
        name: title,
        description: "Private notes",
        steps: [{ name: "Prepare", position: 0, color: "#3b82f6", is_start_step: true }],
      })),
    });
    const imported = await request("import_workflow_kandev", { workspace_id, document });
    await expect(imported).toContainText("Already exists, will skip " + name);
    await expect(imported).toContainText("Import " + next);
    await assertNoDocumentHorizontalOverflow(testPage);
    expect(await workflows()).toHaveLength(1);
    await testPage.reload();
    await imported.getByTestId("hold-confirm").click();
    await expect
      .poll(async () => (await workflows()).map((w) => w.name).sort())
      .toEqual([next, name]);
  } finally {
    for (const workflow of await workflows()) await apiClient.deleteWorkflow(workflow.id);
  }
});

test("repository settings approval protects a later manual script edit", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const { workspaceId, repositoryId, agentProfileId } = seedData;
  const current = () => apiClient.getRepository(repositoryId);
  const before = await current();
  const args = {
    target: { resource_type: "repository", resource_id: repositoryId },
    changes: { dev_script: "echo private-preview" },
  };
  const request = async () => {
    const task = await apiClient.createTaskWithAgent(
      workspaceId,
      "Adjust local preview",
      agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify(args)})`,
          'e2e:message("Repository options requested")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Repository options requested", 30_000);
    const response = await apiClient.rawRequest(
      "GET",
      `/api/v1/workspaces/${workspaceId}/holds?status=held`,
    );
    expect(response.ok).toBe(true);
    const { holds } = (await response.json()) as {
      holds: { task_id: string; action: string }[] | null;
    };
    const pending = holds?.find((item) => item.task_id === task.id);
    expect(pending?.action).toBe("mcp.update_settings");
    expect(JSON.stringify(pending)).not.toContain("private-preview");
    await testPage.goto(`/t/${task.id}`);
    const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
    await expect(card).toContainText("Change repository settings");
    await expect(card).toContainText(before.name);
    await expect(card).toContainText("Dev Script");
    await expect(card).not.toContainText("private-preview");
    return card;
  };
  try {
    const stale = await request();
    expect((await current()).dev_script).toBe(before.dev_script);
    await apiClient.updateRepository(repositoryId, { dev_script: "echo manual" });
    await stale.getByTestId("hold-confirm").click();
    await expect(
      testPage.getByText(/The action failed. Check the conversation/).first(),
    ).toBeVisible();
    expect((await current()).dev_script).toBe("echo manual");
    const fresh = await request();
    await testPage.reload();
    await assertNoDocumentHorizontalOverflow(testPage);
    await fresh.getByTestId("hold-confirm").click();
    await expect.poll(async () => (await current()).dev_script).toBe(args.changes.dev_script);
  } finally {
    await apiClient.updateRepository(repositoryId, { dev_script: before.dev_script });
  }
});

test("execution settings wait for review before writing scripts, sets and environments", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(150_000);
  const { workspaceId, repositoryId, agentProfileId } = seedData;
  const repo = await apiClient.getRepository(repositoryId);
  const read = async (path: string) => {
    const response = await apiClient.rawRequest("GET", "/api/v1/" + path);
    expect(response.ok).toBe(true);
    return response.json() as Promise<Record<string, string>>;
  };
  const request = async (
    resource_type: string,
    resource_id: string,
    changes: Record<string, unknown>,
  ) => {
    const args = { target: { resource_type, resource_id }, changes };
    const task = await apiClient.createTaskWithAgent(
      workspaceId,
      "Review execution settings",
      agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify(args)})`,
          'e2e:message("Execution settings requested")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Execution settings requested", 30_000);
    await testPage.goto(`/t/${task.id}`);
    const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
    await expect(card).toBeVisible();
    await expect(card).not.toContainText("private-preview");
    await assertNoDocumentHorizontalOverflow(testPage);
    return card;
  };
  const script = await apiClient.createRepositoryScript(
    repositoryId,
    "Preview script",
    "echo original",
  );
  try {
    const card = await request("repository_script", script.id, { command: "echo private-preview" });
    await expect(card).toContainText(repo.name);
    await expect(card).toContainText(script.name);
    expect((await read("scripts/" + script.id)).command).toBe(script.command);
    await card.getByTestId("hold-confirm").click();
    await expect
      .poll(async () => (await read("scripts/" + script.id)).command)
      .toBe("echo private-preview");
  } finally {
    await apiClient.rawRequest("DELETE", "/api/v1/scripts/" + script.id);
  }
  const set = await apiClient.createRepositorySet(workspaceId, "Preview group", [
    { repositoryId, baseBranch: "main" },
  ]);
  try {
    const saved = () => readSet(apiClient, workspaceId, set.id);
    const card = await request("repository_set", set.id, {
      repository_ids: [repositoryId],
      description: "private-preview",
    });
    await expect(card).toContainText("resets saved base branches");
    await expect(card).toContainText(repo.name);
    expect((await saved())?.repositories[0].base_branch).toBe("main");
    await card.getByTestId("hold-confirm").click();
    await expect.poll(async () => (await saved())?.description).toBe("private-preview");
    expect((await saved())?.repositories[0].base_branch || "").toBe("");
    const branches = await request("repository_set", set.id, {
      "repository_set.repositories": [{ repository_id: repositoryId, base_branch: "release/v2" }],
    });
    await testPage.reload();
    await expect(branches).toContainText("release/v2");
    await expect(branches).not.toContainText("resets saved base branches");
    await assertNoDocumentHorizontalOverflow(testPage);
    expect((await saved())?.repositories[0].base_branch || "").toBe("");
    await branches.getByTestId("hold-confirm").click();
    await expect.poll(async () => (await saved())?.repositories[0].base_branch).toBe("release/v2");
  } finally {
    await apiClient.deleteRepositorySet(set.id);
  }
  const response = await apiClient.rawRequest("POST", "/api/v1/environments", {
    name: "Build " + workspaceId,
    kind: "docker_image",
    image_tag: "original",
  });
  expect(response.ok).toBe(true);
  const env = (await response.json()) as { id: string };
  try {
    const card = await request("environment", env.id, { image_tag: "private-preview" });
    await expect(card).toContainText("other workspaces");
    expect((await read("environments/" + env.id)).image_tag).toBe("original");
    await testPage.reload();
    await card.getByTestId("hold-confirm").click();
    await expect
      .poll(async () => (await read("environments/" + env.id)).image_tag)
      .toBe("private-preview");
  } finally {
    await apiClient.rawRequest("DELETE", "/api/v1/environments/" + env.id);
  }
});

test("watch settings wait for confirmation after reload", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(120_000);
  const { workspaceId, agentProfileId, repositoryId } = seedData;
  const watch = await seedLinearWatcher(apiClient, seedData);
  try {
    const current = () => apiClient.getLinearIssueWatch(workspaceId, watch.id);
    expect((await current())?.enabled).toBe(true);
    const args = {
      target: {
        resource_type: "linear_issue_watch",
        workspace_id: workspaceId,
        resource_id: watch.id,
      },
      changes: { enabled: false, prompt: "private-watch" },
    };
    const task = await apiClient.createTaskWithAgent(
      workspaceId,
      "Review watch settings",
      agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify(args)})`,
          'e2e:message("Watch change requested")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Watch change requested", 30_000);
    await testPage.goto(`/t/${task.id}`);
    const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
    await expect(card).toContainText("Linear");
    await expect(card).toContainText("Disabled");
    await expect(card).not.toContainText("private-watch");
    await assertNoDocumentHorizontalOverflow(testPage);
    expect((await current())?.enabled).toBe(true);
    expect((await current())?.prompt).not.toBe("private-watch");
    await testPage.reload();
    await card.getByTestId("hold-confirm").click();
    await expect.poll(current).toMatchObject({ enabled: false, prompt: "private-watch" });
  } finally {
    await apiClient.rawRequest(
      "DELETE",
      `/api/v1/linear/watches/issue/${watch.id}?workspace_id=${workspaceId}`,
    );
  }
});

test("repository set metadata applies immediately and undo preserves branches", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const { workspaceId, repositoryId, agentProfileId } = seedData;
  const set = await apiClient.createRepositorySet(
    workspaceId,
    "Original group",
    [{ repositoryId, baseBranch: "main" }],
    "Old notes",
  );
  try {
    const saved = () => readSet(apiClient, workspaceId, set.id);
    const args = {
      target: { resource_type: "repository_set", resource_id: set.id },
      changes: { "repository_set.name": "Release group", description: "New notes" },
    };
    const task = await apiClient.createTaskWithAgent(
      workspaceId,
      "Rename repository group",
      agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify(args)})`,
          'e2e:message("Group updated")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Group updated", 30_000);
    expect(await saved()).toMatchObject({
      name: "Release group",
      description: "New notes",
      repositories: [{ base_branch: "main" }],
    });
    await testPage.goto(`/t/${task.id}`);
    const receipt = testPage
      .getByTestId("task-thread")
      .getByTestId("change-receipt")
      .filter({ hasText: "Updated repository set" });
    await expect(receipt).toContainText("Original group → Release group");
    await expect(receipt).toContainText("Old notes → New notes");
    await expect(testPage.getByTestId("confirmation-card")).toHaveCount(0);
    await assertNoDocumentHorizontalOverflow(testPage);
    await testPage.reload();
    await receipt.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(receipt).toHaveAttribute("data-status", "undone");
    expect(await saved()).toMatchObject({
      name: set.name,
      description: "Old notes",
      repositories: [{ base_branch: "main" }],
    });
  } finally {
    await apiClient.deleteRepositorySet(set.id);
  }
});

async function readSet(apiClient: ApiClient, workspaceId: string, id: string) {
  return (await apiClient.listRepositorySets(workspaceId)).repository_sets.find(
    (item) => item.id === id,
  );
}

test("personal preferences apply without exposing values and undo after reload", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const { workspaceId, repositoryId, agentProfileId } = seedData;
  const read = async () => (await apiClient.getUserSettings()).settings;
  const initial = await read();
  const original = {
    terminal_font_family: initial.terminal_font_family ?? "",
    tasks_list_show_details: initial.tasks_list_show_details ?? false,
  };
  const changes = {
    terminal_font_family: "private-font-receipt",
    tasks_list_show_details: !original.tasks_list_show_details,
  };
  const args = { target: { resource_type: "user_settings" }, changes };
  const mixed = {
    target: args.target,
    changes: {
      "user_settings.changes_panel_layout": "tree",
      terminal_font_family: "rejected-font",
    },
  };
  try {
    const task = await apiClient.createTaskWithAgent(
      workspaceId,
      "Change my personal preferences",
      agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify(mixed)})`,
          `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify(args)})`,
          'e2e:message("Personal settings updated")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Personal settings updated", 30_000);
    expect(await read()).toMatchObject(changes);
    const history = await apiClient.rawRequest(
      "GET",
      `/api/v1/workspaces/${workspaceId}/changes?session_id=${task.session_id}`,
    );
    expect(history.ok).toBe(true);
    const data = await history.text();
    const { changes: receipts } = JSON.parse(data) as { changes: { kind: string }[] };
    expect(receipts.filter((receipt) => receipt.kind === "user_settings.update")).toHaveLength(1);
    expect(data).not.toContain("rejected-font");
    expect(data).not.toContain(changes.terminal_font_family);
    await testPage.goto(`/t/${task.id}`);
    const receipt = testPage
      .getByTestId("task-thread")
      .getByTestId("change-receipt")
      .filter({ hasText: "Updated personal preferences" });
    await expect(receipt).toHaveAttribute("data-status", "applied");
    await expect(receipt).not.toContainText(changes.terminal_font_family);
    await assertNoDocumentHorizontalOverflow(testPage);
    await testPage.reload();
    await receipt.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(receipt).toHaveAttribute("data-status", "undone");
    await expect.poll(read).toMatchObject(original);
  } finally {
    await apiClient.saveUserSettings(original);
  }
});

test("integration defaults and GitHub presets undo separately from GitHub scope approval", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(150_000);
  const { workspaceId, repositoryId, agentProfileId } = seedData;
  const setting = async (resource_type: string, changes: Record<string, unknown>) => {
    const args = { target: { resource_type, workspace_id: workspaceId }, changes };
    const task = await apiClient.createTaskWithAgent(
      workspaceId,
      "Update integration preferences",
      agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify(args)})`,
          'e2e:message("Integration request finished")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Integration request finished", 30_000);
    await testPage.goto(`/t/${task.id}`);
    return task.session_id;
  };
  const read = async (path: string) => {
    const res = await apiClient.rawRequest("GET", `/api/v1/${path}?workspace_id=${workspaceId}`);
    expect(res.ok).toBe(true);
    return res.json();
  };
  const undo = async (text: string) => {
    const receipt = testPage
      .getByTestId("task-thread")
      .getByTestId("change-receipt")
      .filter({ hasText: text });
    await expect(receipt).toHaveAttribute("data-status", "applied");
    await testPage.reload();
    await receipt.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(receipt).toHaveAttribute("data-status", "undone");
  };
  await apiClient.setLinearConfig({
    workspaceId,
    secret: "lin_api_linear_edit",
    defaultTeamKey: "ENG",
  });
  await apiClient.waitForIntegrationAuthHealthy("linear", { workspaceId });
  await setting("linear_settings", { defaultTeamKey: "OPS" });
  expect(await read("linear/config")).toMatchObject({ defaultTeamKey: "OPS", hasSecret: true });
  await undo("ENG → OPS");
  expect(await read("linear/config")).toMatchObject({ defaultTeamKey: "ENG", hasSecret: true });
  const path = "github/workspace-settings";
  const baseline = await read(path);
  const presets = [{ id: "one", kind: "pr", label: "Discussion", customQuery: "private-filter" }];
  try {
    const id = await setting("github_settings", {
      saved_presets: presets,
      default_query_presets: { pr: [], issue: [] },
    });
    expect((await read(path)).saved_presets).toEqual(presets);
    const history = await apiClient.rawRequest(
      "GET",
      `/api/v1/workspaces/${workspaceId}/changes?session_id=${id}`,
    );
    expect(history.ok).toBe(true);
    expect(await history.text()).not.toContain("private-filter");
    await undo("Updated GitHub presets");
    expect((await read(path)).saved_presets).toEqual(baseline.saved_presets);
    await setting("github_settings", {
      repo_scope_mode: "selected",
      repo_scope_orgs: ["acme"],
      saved_presets: presets,
    });
    const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
    await expect(card).toContainText("acme");
    await expect(card).not.toContainText("private-filter");
    await assertNoDocumentHorizontalOverflow(testPage);
    expect((await read(path)).saved_presets).toEqual(baseline.saved_presets);
    await testPage.reload();
    await card.getByTestId("hold-confirm").click();
    await expect
      .poll(() => read(path))
      .toMatchObject({
        repo_scope_mode: "selected",
        repo_scope_orgs: ["acme"],
        saved_presets: presets,
      });
  } finally {
    const restore = await apiClient.rawRequest("PUT", "/api/v1/github/workspace-settings", {
      workspace_id: workspaceId,
      repo_scope_mode: baseline.repo_scope_mode,
      repo_scope_orgs: baseline.repo_scope_orgs,
      repo_scope_repos: baseline.repo_scope_repos,
      saved_presets: baseline.saved_presets,
      default_query_presets: baseline.default_query_presets ?? null,
    });
    expect(restore.ok).toBe(true);
  }
});

test("managed settings preserve utility bindings and hold maintenance until confirmation", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(150_000);
  const { workspaceId, repositoryId, agentProfileId } = seedData;
  const setting = async (
    resource_type: string,
    changes: Record<string, unknown>,
    resource_id?: string,
  ) => {
    const args = { target: { resource_type, resource_id }, changes };
    const task = await apiClient.createTaskWithAgent(
      workspaceId,
      "Update managed settings",
      agentProfileId,
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [repositoryId],
        description: [
          `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify(args)})`,
          'e2e:message("Managed request finished")',
        ].join("\n"),
      },
    );
    await waitForAgentMessage(apiClient, task.session_id!, "Managed request finished", 30_000);
    await testPage.goto(`/t/${task.id}`);
  };
  const read = async (path: string) => {
    const res = await apiClient.rawRequest("GET", path);
    expect(res.ok).toBe(true);
    return res.json();
  };
  const id = "builtin-commit-message";
  const utility = "/api/v1/utility/agents/" + id;
  const storage = "/api/v1/system/storage/settings";
  const agent = await read(utility);
  const { settings } = await read(storage);
  const minutes = settings.idle_for_minutes === 15 ? 20 : 15;
  try {
    const name = "Renamed commit helper";
    await setting("utility_agent", { name }, id);
    const receipt = testPage
      .getByTestId("task-thread")
      .getByTestId("change-receipt")
      .filter({ hasText: "Updated utility agent details" });
    await expect(receipt).toContainText(name);
    await expect(receipt).toHaveAttribute("data-status", "applied");
    expect(await read(utility)).toMatchObject({
      name,
      agent_profile_id: agent.agent_profile_id,
      profile_binding_state: agent.profile_binding_state,
    });
    await testPage.reload();
    await receipt.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(receipt).toHaveAttribute("data-status", "undone");
    expect((await read(utility)).name).toBe(agent.name);
    await setting("storage_maintenance", { idle_for_minutes: minutes });
    const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
    await expect(card).toContainText("Require idle for (minutes) " + minutes);
    await expect(card).toContainText("permanently delete");
    await assertNoDocumentHorizontalOverflow(testPage);
    expect((await read(storage)).settings).toEqual(settings);
    await testPage.reload();
    await card.getByTestId("hold-confirm").click();
    await expect.poll(async () => (await read(storage)).settings.idle_for_minutes).toBe(minutes);
  } finally {
    if ((await read(utility)).name !== agent.name)
      expect((await apiClient.rawRequest("PATCH", utility, { name: agent.name })).ok).toBe(true);
    if ((await read(storage)).settings.idle_for_minutes === minutes)
      expect(
        (await apiClient.rawRequest("PATCH", storage, { settings, confirmations: {} })).ok,
      ).toBe(true);
  }
});

test("plan receipts restore the previous content after reload without sharing the body", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90000);
  const { workspaceId, repositoryId, agentProfileId } = seedData;
  const task = await apiClient.createTaskWithAgent(
    workspaceId,
    "Revise a launch plan",
    agentProfileId,
    {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [repositoryId],
      description: [
        'e2e:mcp:kandev:create_task_plan_kandev({"task_id":"{task_id}","title":"Launch checklist","content":"private-original"})',
        'e2e:mcp:kandev:update_task_plan_kandev({"task_id":"{task_id}","title":"Revised checklist","content":"private-replacement","expected_version":"{plan_version}"})',
        'e2e:message("Plan revision complete")',
      ].join("\n"),
    },
  );
  await waitForAgentMessage(apiClient, task.session_id!, "Plan revision complete", 30000);
  expect((await apiClient.getTaskPlan(task.id))?.content).toBe("private-replacement");
  const response = await apiClient.rawRequest(
    "GET",
    `/api/v1/workspaces/${workspaceId}/changes?session_id=${task.session_id}`,
  );
  expect(response.ok).toBe(true);
  expect(await response.text()).not.toContain("private-");
  await testPage.goto(`/t/${task.id}`);
  const receipts = testPage.getByTestId("task-thread").getByTestId("change-receipt");
  await expect(receipts).toHaveCount(2, { timeout: 15_000 });
  await expect(receipts.filter({ hasText: "Created plan Launch checklist" })).toBeVisible();
  const edit = receipts.filter({ hasText: "Updated plan Revised checklist" });
  await expect(edit).toHaveAttribute("data-status", "applied");
  await testPage.reload();
  await edit.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(edit).toHaveAttribute("data-status", "undone");
  expect(await apiClient.getTaskPlan(task.id)).toMatchObject({
    content: "private-original",
    title: "Launch checklist",
  });
  await assertNoDocumentHorizontalOverflow(testPage);
});

test("a waiting task restores its title and launch prompt together", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(120_000);
  const { workspaceId, workflowId, agentProfileId, repositoryId, startStepId } = seedData;
  const options = {
    workflow_id: workflowId,
    workflow_step_id: startStepId,
    repository_ids: [repositoryId],
  };
  const blocker = await apiClient.createTask(workspaceId, "Wait for approval", options);
  const author = await apiClient.createTaskWithAgent(
    workspaceId,
    "Prepare follow-up",
    agentProfileId,
    {
      ...options,
      description: [
        `e2e:mcp:kandev:create_task_kandev(${JSON.stringify({ title: "Waiting draft", workspace_id: workspaceId, workflow_id: workflowId, repository_id: repositoryId, agent_profile_id: agentProfileId, blocked_by: [blocker.id], start_agent: true, prompt: "private-initial" })})`,
        'e2e:message("Follow-up queued")',
      ].join("\n"),
    },
  );
  await waitForAgentMessage(apiClient, author.session_id!, "Follow-up queued", 30_000);
  const subject = (await apiClient.listTasks(workspaceId)).tasks.find(
    (t) => t.title === "Waiting draft",
  );
  expect(subject).toBeDefined();
  const editor = await apiClient.createTaskWithAgent(
    workspaceId,
    "Refresh the brief",
    agentProfileId,
    {
      ...options,
      description: [
        `e2e:mcp:kandev:update_task_kandev(${JSON.stringify({ task_id: subject!.id, title: "Revised draft", deferred_launch_prompt: "private-edited" })})`,
        'e2e:message("Follow-up revised")',
      ].join("\n"),
    },
  );
  await waitForAgentMessage(apiClient, editor.session_id!, "Follow-up revised", 30_000);
  const history = await apiClient.rawRequest(
    "GET",
    `/api/v1/workspaces/${workspaceId}/changes?session_id=${editor.session_id}`,
  );
  expect(history.ok).toBe(true);
  const body = await history.text();
  expect(body).toContain("launch_prompt_changed");
  expect(body).not.toContain("private-");
  await testPage.goto(`/t/${editor.id}`);
  const receipt = testPage
    .getByTestId("task-thread")
    .getByTestId("change-receipt")
    .filter({ hasText: "Updated the launch prompt for Revised draft" });
  await expect(receipt).toContainText("Waiting draft");
  await testPage.reload();
  await receipt.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(receipt).toHaveAttribute("data-status", "undone");
  expect(
    (await apiClient.listTasks(workspaceId)).tasks.find((t) => t.id === subject!.id)?.title,
  ).toBe("Waiting draft");
  await assertNoDocumentHorizontalOverflow(testPage);
});

test("review receipts restore an earlier finding after reload without sharing review text", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const publish = (body: string) =>
    `e2e:mcp:kandev:publish_review_findings_kandev(${JSON.stringify({ summary: "private-summary", findings: [{ file: "private-file.ts", line: 1, title: "private-title", category: "correctness", severity: "major", body }] })})`;
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    "Check release notes",
    seedData.agentProfileId,
    {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [seedData.repositoryId],
      description: [
        publish("private-first"),
        publish("private-second"),
        'e2e:message("Review completed")',
      ].join("\n"),
    },
  );
  await waitForAgentMessage(apiClient, task.session_id!, "Review completed", 30_000);
  const review = () =>
    apiClient.wsRequest<{ findings: { body: string }[]; runs: unknown[] }>("task.review.get", {
      task_id: task.id,
    });
  expect((await review()).findings).toMatchObject([{ body: "private-second" }]);
  const history = await apiClient.rawRequest(
    "GET",
    `/api/v1/workspaces/${seedData.workspaceId}/changes?session_id=${task.session_id}`,
  );
  expect(history.ok).toBe(true);
  const text = await history.text();
  expect(text).toContain("task_review.publish");
  expect(text).not.toContain("private-");
  await testPage.goto(`/t/${task.id}`);
  const receipts = testPage
    .getByTestId("task-thread")
    .getByTestId("change-receipt")
    .filter({ hasText: "Published review for Check release notes" });
  await expect(receipts).toHaveCount(2);
  await testPage.reload();
  await expect(receipts).toHaveCount(2);
  const latest = receipts.last();
  await latest.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(latest).toHaveAttribute("data-status", "undone");
  const restored = await review();
  expect(restored.findings).toMatchObject([{ body: "private-first" }]);
  expect(restored.runs).toHaveLength(1);
  await assertNoDocumentHorizontalOverflow(testPage);
});

test("canvas state receipts keep values private and undo after reload", async ({
  testPage,
  backend,
  apiClient,
  seedData,
}) => {
  test.setTimeout(120_000);
  const release = await enableCanvasFeature(backend, apiClient, seedData.workspaceId);
  try {
    const seeded = await createTaskCanvas(testPage, apiClient, seedData);
    const { canvas, session, taskSessionId } = seeded;
    const published = await publishTaskCanvas({
      apiClient,
      ...seeded,
      useMobileSubmit: true,
      sourceOptions: { noPermissions: true },
    });
    expect(published.active_release_id).toBeTruthy();
    const args = {
      canvas_id: canvas.id,
      key: "private-filter",
      value: "private-selection",
      expected_revision: 0,
    };
    await session.sendMessageViaButton(
      `e2e:mcp:kandev:set_canvas_state_kandev(${JSON.stringify(args)})`,
    );
    const receipt = testPage.getByTestId("change-receipt").filter({ hasText: canvas.title });
    await expect(receipt).toHaveAttribute("data-status", "applied", { timeout: 30_000 });
    await testPage.reload();
    await receipt.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(receipt).toHaveAttribute("data-status", "undone");
    const history = await apiClient.rawRequest(
      "GET",
      `/api/v1/workspaces/${seedData.workspaceId}/changes?session_id=${taskSessionId}`,
    );
    const text = await history.text();
    expect(text).toContain("canvas.state");
    expect(text).not.toContain(args.key);
    expect(text).not.toContain(args.value);
  } finally {
    await release();
  }
});

test("changed canvas source invalidates a pending release", async ({
  testPage,
  apiClient,
  seedData,
  backend,
}) => {
  test.setTimeout(120_000);
  const release = await enableCanvasFeature(backend, apiClient, seedData.workspaceId);
  try {
    const { canvas, session, taskId, taskSessionId } = await createTaskCanvas(
      testPage,
      apiClient,
      seedData,
    );
    const workspace = await waitForSessionWorkspace(apiClient, taskId, taskSessionId);
    try {
      writeCanvasSource(workspace, canvas, { minimalPermissions: true });
      const args = { canvas_id: canvas.id, source_path: `.kandev/canvases/${canvas.id}` };
      await session.sendMessageViaButton(
        `e2e:mcp:kandev:publish_canvas_kandev(${JSON.stringify(args)})`,
      );
      const card = testPage
        .getByTestId("task-thread-decisions")
        .getByTestId("confirmation-card")
        .filter({ hasText: "Publish canvas" });
      await expect(card).toContainText("API reads", { timeout: 30_000 });
      expect(await listCanvasReleases(apiClient, canvas.id)).toHaveLength(0);
      appendFileSync(join(workspace, args.source_path, "index.html"), "<!-- updated -->");
      const completed = waitForHttp(testPage, "POST", /\/holds\/[^/]+\/confirm$/);
      await card.getByTestId("hold-confirm").click();
      expect(await (await completed).json()).toMatchObject({
        hold: { status: "failed", error: expect.stringContaining("source changed") },
      });
      expect(await listCanvasReleases(apiClient, canvas.id)).toHaveLength(0);
    } finally {
      removeCanvasSource(workspace, canvas.id);
    }
  } finally {
    await release();
  }
});

test("a turn-end move produces a single stage receipt in the requesting conversation", async ({
  apiClient,
  testPage,
  seedData,
}) => {
  test.setTimeout(90_000);
  const { workspaceId, workflowId, startStepId, repositoryId, agentProfileId } = seedData;
  const target = await apiClient.createWorkflowStep(
    workflowId,
    "Awaiting handoff",
    seedData.steps.length,
  );
  const task = await apiClient.createTask(workspaceId, "Check the handoff", {
    workflow_id: workflowId,
    workflow_step_id: startStepId,
    repository_ids: [repositoryId],
  });
  const args = { task_id: task.id, workflow_id: workflowId, workflow_step_id: target.id };
  const { session_id: sessionId } = await apiClient.launchSession({
    task_id: task.id,
    agent_profile_id: agentProfileId,
    workflow_step_id: startStepId,
    prompt: [
      `e2e:mcp:kandev:move_task_kandev(${JSON.stringify(args)})`,
      'e2e:message("Move scheduled")',
      "e2e:delay(4000)",
    ].join("\n"),
  });
  const stage = async () => (await apiClient.getTask(task.id)).workflow_step_id;
  const changes = async () => {
    const response = await apiClient.rawRequest(
      "GET",
      `/api/v1/workspaces/${workspaceId}/changes?session_id=${sessionId}`,
    );
    expect(response.ok).toBe(true);
    const body = (await response.json()) as {
      changes: { kind: string; task_id: string; resource_id: string; status: string }[] | null;
    };
    return (body.changes ?? []).filter((change) => change.kind === "task.stage");
  };
  await waitForAgentMessage(apiClient, sessionId, "Move scheduled", 30_000);
  const source = await stage();
  expect(source).not.toBe(target.id);
  expect(await changes()).toHaveLength(0);
  await expect.poll(stage, { timeout: 30_000 }).toBe(target.id);
  await testPage.goto(`/t/${task.id}?sessionId=${sessionId}`);
  const receipt = testPage
    .getByTestId("task-thread")
    .getByTestId("change-receipt")
    .filter({ hasText: "Awaiting handoff" });
  await expect(receipt).toHaveAttribute("data-status", "applied");
  expect(await changes()).toEqual([
    expect.objectContaining({ task_id: task.id, resource_id: task.id, status: "applied" }),
  ]);
  await testPage.reload();
  await receipt.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(receipt).toHaveAttribute("data-status", "undone");
  expect(await stage()).toBe(source);
  expect(await changes()).toEqual([expect.objectContaining({ status: "undone" })]);
});

test("session decisions hold child cancellation and additional launches across reload", async ({
  apiClient,
  testPage,
  seedData,
}) => {
  test.setTimeout(150_000);
  const { workspaceId, workflowId, startStepId, repositoryId, agentProfileId } = seedData;
  const options = {
    workflow_id: workflowId,
    workflow_step_id: startStepId,
    repository_ids: [repositoryId],
  };
  const parent = await apiClient.createTask(workspaceId, "Coordinate review", options);
  const child = await apiClient.createTaskWithAgent(workspaceId, "Draft report", agentProfileId, {
    ...options,
    parent_id: parent.id,
    description: 'e2e:message("Draft started")\ne2e:delay(90000)',
  });
  await waitForAgentMessage(apiClient, child.session_id!, "Draft started", 30_000);
  const childState = async () =>
    (await apiClient.listTaskSessions(child.id)).sessions.find((s) => s.id === child.session_id)
      ?.state;
  const sessions = async () => (await apiClient.listTaskSessions(parent.id)).sessions;
  const spawn = {
    task_id: parent.id,
    name: "Second opinion",
    prompt: 'e2e:message("Independent review")',
  };
  const { session_id: sender } = await apiClient.launchSession({
    task_id: parent.id,
    agent_profile_id: agentProfileId,
    workflow_step_id: startStepId,
    prompt: [
      `e2e:mcp:kandev:stop_task_kandev(${JSON.stringify({ task_id: child.id })})`,
      `e2e:mcp:kandev:spawn_session_kandev(${JSON.stringify(spawn)})`,
      'e2e:message("Decision requests ready")',
    ].join("\n"),
  });
  await waitForAgentMessage(apiClient, sender, "Decision requests ready", 30_000);
  await testPage.goto(`/t/${parent.id}?sessionId=${sender}`);
  const cards = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
  await expect(cards).toHaveCount(2, { timeout: 15_000 });
  await testPage.reload();
  const stop = cards.filter({ hasText: "Stop child task" });
  const launch = cards.filter({ hasText: "Start another session" });
  await expect(stop).toContainText("Draft report", { timeout: 15_000 });
  await expect(launch).toContainText(spawn.name);
  await expect(launch).not.toContainText("Independent review");
  expect(await childState()).toBe("RUNNING");
  expect(await sessions()).toHaveLength(1);
  const confirmStop = waitForHttp(testPage, "POST", /\/holds\/[^/]+\/confirm$/);
  await stop.getByTestId("hold-confirm").click();
  expect(await (await confirmStop).json()).toMatchObject({ hold: { status: "confirmed" } });
  await expect.poll(childState).toBe("CANCELLED");
  expect(await sessions()).toHaveLength(1);
  const confirmLaunch = waitForHttp(testPage, "POST", /\/holds\/[^/]+\/confirm$/);
  await launch.getByTestId("hold-confirm").click();
  expect(await (await confirmLaunch).json()).toMatchObject({ hold: { status: "confirmed" } });
  await expect.poll(sessions).toHaveLength(2);
  const peer = (await sessions()).find((s) => s.id !== sender);
  expect(peer?.agent_profile_id).toBe(agentProfileId);
  await waitForAgentMessage(apiClient, peer!.id, "Independent review", 30_000);
  await testPage.reload();
  await expect(cards).toHaveCount(0);
});

test("interrupt decisions wait for approval before queuing or replacing a child turn", async ({
  apiClient,
  testPage,
  seedData,
}) => {
  test.setTimeout(150_000);
  const { workspaceId, workflowId, startStepId, repositoryId, agentProfileId } = seedData;
  const options = {
    workflow_id: workflowId,
    workflow_step_id: startStepId,
    repository_ids: [repositoryId],
  };
  const parent = await apiClient.createTask(workspaceId, "Coordinate research", options);
  const child = await apiClient.createTaskWithAgent(workspaceId, "Check figures", agentProfileId, {
    ...options,
    parent_id: parent.id,
    description: 'e2e:message("Checking figures")\ne2e:delay(90000)',
  });
  const session = child.session_id!;
  await waitForAgentMessage(apiClient, session, "Checking figures", 30_000);
  const identity = await apiClient.getQueueSessionIdentity(child.id, session);
  const request = {
    task_id: child.id,
    delivery_mode: "interrupt",
    operation_id: "new-scope",
    prompt: 'e2e:message("Updated figures ready")',
  };
  const { session_id: sender } = await apiClient.launchSession({
    task_id: parent.id,
    agent_profile_id: agentProfileId,
    workflow_step_id: startStepId,
    prompt: [
      `e2e:mcp:kandev:message_task_kandev(${JSON.stringify(request)})`,
      'e2e:message("Interrupt requested")',
    ].join("\n"),
  });
  await waitForAgentMessage(apiClient, sender, "Interrupt requested", 30_000);
  await testPage.goto(`/t/${parent.id}?sessionId=${sender}`);
  const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
  await expect(card).toContainText("Interrupt child task");
  await testPage.reload();
  await expect(card).toContainText("Check figures");
  await expect(card).toContainText("may cancel the current turn");
  await expect(card).not.toContainText("Updated figures ready");
  expect((await apiClient.getQueueStatus(identity)).count).toBe(0);
  expect(
    (await apiClient.listTaskSessions(child.id)).sessions.find((s) => s.id === session)?.state,
  ).toBe("RUNNING");
  const confirmation = waitForHttp(testPage, "POST", /\/holds\/[^/]+\/confirm$/);
  await card.getByTestId("hold-confirm").click();
  expect(await (await confirmation).json()).toMatchObject({ hold: { status: "confirmed" } });
  await waitForAgentMessage(apiClient, session, "Updated figures ready", 30_000);
  await expect(card).toHaveCount(0);
});
