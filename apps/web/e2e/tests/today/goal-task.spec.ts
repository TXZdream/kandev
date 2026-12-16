import { test, expect } from "../../fixtures/test-base";
import { entries, openConversation, sendFromToday } from "./conversation-helpers";
import { KanbanPage } from "../../pages/kanban-page";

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
  await panel.getByTestId("quick-chat-close").click();
  if (isMobile) {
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
  const receiptsToggle = panel.getByTestId("change-receipts-toggle");
  await expect(receiptsToggle).toBeVisible({ timeout: 30000 });
  await receiptsToggle.click();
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
    await expect(testPage.getByTestId("assistant-panel")).toBeVisible();
    await testPage.getByTestId("sidebar-today").click();
  }
  await receipt.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(receipt).toHaveAttribute("data-status", "undone");
  if (!isMobile) {
    await board.openFromSidebar();
    await expect(column).toHaveCount(0);
  }
  expect(
    (await apiClient.listWorkflowSteps(seedData.workflowId)).steps.some(
      (step) => step.id === stage!.id,
    ),
  ).toBe(false);
});

for (const entry of entries) {
  test(`${entry} applies a mixed workflow edit and holds creation separately`, async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const { workspaceId } = seedData;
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
    const workflows = async () => (await apiClient.listWorkflows(workspaceId)).workflows;
    const created = async () => (await workflows()).filter((item) => item.name === create.name);
    const edited = async () => (await workflows()).find((item) => item.id === original.id);
    try {
      const panel = await openConversation(entry, testPage, apiClient, seedData, prompt);
      const receiptsToggle = panel.getByTestId("change-receipts-toggle");
      await expect(receiptsToggle).toBeVisible({ timeout: 30_000 });
      await receiptsToggle.click();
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
      await expect(card).toHaveCount(0);
      await expect(receipt).toHaveAttribute("data-status", "undone");
      await expect.poll(async () => (await created()).length).toBe(1);
    } finally {
      for (const workflow of await created()) await apiClient.deleteWorkflow(workflow.id);
      await apiClient.deleteWorkflow(original.id);
    }
  });
}

test("pending decisions move between Today and Assistant and survive a failed request", async ({
  testPage,
  seedData,
}) => {
  test.setTimeout(90_000);
  const prompt = ["First approval", "Second approval"]
    .map(
      (name) =>
        `e2e:mcp:kandev-configuration:create_workflow_kandev(${JSON.stringify({ workspace_id: seedData.workspaceId, name })})`,
    )
    .join("\n");
  const panel = await sendFromToday(testPage, prompt);
  const cards = testPage.getByTestId("confirmation-card");
  const count = testPage.getByTestId("today-toggle-needs-you");
  await expect(panel.getByTestId("confirmation-card")).toHaveCount(2, { timeout: 30000 });
  await expect(cards).toHaveCount(2);
  await expect(count).toContainText("2");
  await panel.getByTestId("quick-chat-close").click();
  await expect(
    testPage.getByTestId("today-dashboard").getByTestId("confirmation-card"),
  ).toHaveCount(2);
  await testPage.getByTestId("today-assistant").click();
  const first = panel.getByTestId("confirmation-card").filter({ hasText: "First approval" });
  const cancel = first.getByRole("button", { name: "Cancel", exact: true });
  await testPage.route(
    "**/holds/*/cancel",
    (route) => route.fulfill({ status: 503, json: { error: "offline" } }),
    { times: 1 },
  );
  await cancel.click();
  await expect(first.getByRole("status")).toBeVisible();
  await expect(cancel).toBeEnabled();
  await cancel.click();
  await expect(first).toHaveCount(0);
  await expect(count).toContainText("1");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Second approval");
  await cards.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(testPage.getByTestId("conversation-holds")).toHaveCount(0);
  await expect(count).toContainText("0");
});
