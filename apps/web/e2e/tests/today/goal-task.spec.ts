import type { Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test-base";
import { openQuickChatSetup, selectAgentIfNeeded } from "../chat/quick-chat-helpers";
import { KanbanPage } from "../../pages/kanban-page";

async function sendFromToday(testPage: Page, prompt: string) {
  await testPage.goto("/");
  await testPage.getByTestId("today-composer-input").fill(prompt);
  await testPage.getByTestId("today-composer-send").click();
  const panel = testPage.getByTestId("quick-chat-panel");
  await expect(panel.getByTestId("task-description-input")).toHaveValue(prompt);
  await selectAgentIfNeeded(panel, testPage);
  await panel.getByTestId("quick-chat-send").click();
  return panel;
}

test("Today creates a task card after a lookup and the Board reflects the task", async ({
  testPage,
  apiClient,
  seedData,
  isMobile,
}) => {
  test.setTimeout(90_000);
  await apiClient.updateWorkspace(seedData.workspaceId, {
    default_agent_profile_id: seedData.agentProfileId,
  });
  const title = "Publish the health report";
  const args = { goal: 'e2e:message("Health report delivered")', title };
  const stale = { ...args, repository_id: "disconnected-repository" };
  const prompt = [
    `e2e:mcp:kandev:list_tasks_kandev(${JSON.stringify({ workflow_id: seedData.workflowId })})`,
    `e2e:mcp:kandev:create_task_from_goal_kandev(${JSON.stringify(stale)})`,
    `e2e:mcp:kandev:create_task_from_goal_kandev(${JSON.stringify(args)})`,
    'e2e:message("Goal request finished")',
  ].join("\n");
  const panel = await sendFromToday(testPage, prompt);
  const card = panel.getByTestId("goal-task-card");
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card.getByTestId("goal-task-workflow-chip")).toContainText("E2E Workflow");
  await expect(card).toContainText("E2E Repo");
  await expect(card).toContainText("Agent");
  const { tasks } = await apiClient.listTasks(seedData.workspaceId);
  const matching = tasks.filter((task) => task.title === title);
  expect(matching).toHaveLength(1);
  const task = matching[0];
  await expect
    .poll(
      async () => {
        const { sessions } = await apiClient.listTaskSessions(task.id);
        if (sessions.length !== 1) return false;
        const [session] = sessions;
        if (session.agent_profile_id !== seedData.agentProfileId) return false;
        const { messages } = await apiClient.listSessionMessages(session.id);
        return messages.some((message) => message.content === "Health report delivered");
      },
      { timeout: 30000 },
    )
    .toBe(true);
  await expect(card.getByRole("link", { name: title })).toHaveAttribute("href", `/t/${task.id}`);
  if (isMobile) {
    await panel.getByTestId("quick-chat-close").tap();
    await testPage.getByTestId("app-nav-trigger").tap();
    await testPage
      .getByTestId("app-nav-sheet")
      .getByRole("link", { name: "Board", exact: true })
      .tap();
  } else {
    await new KanbanPage(testPage).openFromSidebar();
  }
  await expect(testPage.getByTestId(`task-card-${task.id}`)).toBeVisible();
});

test("Today changes a workflow and undoes the new stage from the assistant", async ({
  testPage,
  apiClient,
  seedData,
  isMobile,
}) => {
  test.setTimeout(90_000);
  const args = {
    workflow_id: seedData.workflowId,
    name: "Validate assistant delivery",
    position: 1,
  };
  const panel = await sendFromToday(
    testPage,
    [
      `e2e:mcp:kandev-configuration:create_workflow_step_kandev(${JSON.stringify(args)})`,
      'e2e:message("Workflow request finished")',
    ].join("\n"),
  );
  const receipt = panel.getByTestId("change-receipt").filter({ hasText: args.name });
  await expect(receipt).toHaveAttribute("data-status", "applied", { timeout: 30000 });
  const { steps } = await apiClient.listWorkflowSteps(seedData.workflowId);
  const stage = steps.find((step) => step.name === args.name);
  expect(stage).toBeDefined();
  const board = new KanbanPage(testPage);
  const column = board.columnByStepId(stage!.id);
  if (!isMobile) {
    await board.openFromSidebar();
    await expect(column).toContainText(args.name);
  }
  await receipt.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(receipt).toHaveAttribute("data-status", "undone");
  if (!isMobile) await expect(column).toHaveCount(0);
  expect(
    (await apiClient.listWorkflowSteps(seedData.workflowId)).steps.some(
      (step) => step.id === stage!.id,
    ),
  ).toBe(false);
});

for (const entry of ["Today", "Board", "Task Thread"]) {
  test(`${entry} applies a mixed workflow edit and holds creation separately`, async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const { workspaceId, workflowId, startStepId, agentProfileId, repositoryId } = seedData;
    const original = await apiClient.createWorkflow(workspaceId, "Before delivery");
    const changes = { name: "Delivery review", description: "Check the release notes" };
    const target = {
      resource_type: "workflow",
      resource_id: original.id,
      workspace_id: workspaceId,
    };
    const create = { workspace_id: workspaceId, name: "Separate rollout" };
    const prompt = [
      `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify({ target, changes })})`,
      `e2e:mcp:kandev-configuration:create_workflow_kandev(${JSON.stringify(create)})`,
      'e2e:message("Workflow requests finished")',
    ].join("\n");
    const openConversation = async () => {
      if (entry === "Today") return sendFromToday(testPage, prompt);
      if (entry === "Board") {
        const panel = await openQuickChatSetup(testPage);
        await selectAgentIfNeeded(panel, testPage);
        await panel.getByTestId("task-description-input").fill(prompt);
        await panel.getByTestId("quick-chat-send").click();
        return panel;
      }
      const task = await apiClient.createTaskWithAgent(
        workspaceId,
        "Review delivery",
        agentProfileId,
        {
          workflow_id: workflowId,
          workflow_step_id: startStepId,
          repository_ids: [repositoryId],
          description: prompt,
        },
      );
      await testPage.goto(`/t/${task.id}`);
      return testPage.getByTestId("task-thread");
    };
    const workflows = async () => (await apiClient.listWorkflows(workspaceId)).workflows;
    const created = async () => (await workflows()).filter((item) => item.name === create.name);
    const edited = async () => (await workflows()).find((item) => item.id === original.id);
    try {
      const panel = await openConversation();
      const receipt = panel.getByTestId("change-receipt").filter({ hasText: changes.name });
      await expect(receipt).toContainText(changes.description, { timeout: 30_000 });
      await expect(receipt).toContainText(original.name);
      expect(await edited()).toMatchObject(changes);
      const card = panel.getByTestId("confirmation-card").filter({ hasText: create.name });
      await expect(card).toBeVisible({ timeout: 30_000 });
      expect(await created()).toHaveLength(0);
      await receipt.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(receipt).toHaveAttribute("data-status", "undone");
      const restored = await edited();
      expect(restored?.name).toBe(original.name);
      expect(restored?.description ?? "").toBe(original.description ?? "");
      await card.getByTestId("hold-confirm").click();
      await expect.poll(async () => (await created()).length).toBe(1);
    } finally {
      for (const workflow of await created()) await apiClient.deleteWorkflow(workflow.id);
      await apiClient.deleteWorkflow(original.id);
    }
  });
}
