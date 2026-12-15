import type { Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test-base";
import { selectAgentIfNeeded } from "../chat/quick-chat-helpers";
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
}) => {
  test.setTimeout(90_000);
  await apiClient.updateWorkspace(seedData.workspaceId, {
    default_agent_profile_id: seedData.agentProfileId,
  });
  const title = "Publish the health report";
  const args = { goal: "Produce a health report for this repository", title };
  const prompt = [
    `e2e:mcp:kandev:list_tasks_kandev(${JSON.stringify({ workflow_id: seedData.workflowId })})`,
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
  await expect(card.getByRole("link", { name: title })).toHaveAttribute("href", `/t/${task.id}`);
  await new KanbanPage(testPage).openFromSidebar();
  await expect(testPage.getByTestId(`task-card-${task.id}`)).toBeVisible();
});

test("Today changes a workflow and undoes the new stage while Board is open", async ({
  testPage,
  apiClient,
  seedData,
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
  await board.openFromSidebar();
  const column = board.columnByStepId(stage!.id);
  await expect(column).toContainText(args.name);
  await receipt.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(receipt).toHaveAttribute("data-status", "undone");
  await expect(column).toHaveCount(0);
  expect(
    (await apiClient.listWorkflowSteps(seedData.workflowId)).steps.some(
      (step) => step.id === stage!.id,
    ),
  ).toBe(false);
});
