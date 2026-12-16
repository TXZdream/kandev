import { test, expect } from "../../fixtures/test-base";
import { KanbanPage } from "../../pages/kanban-page";

test.describe("Today Inbox", () => {
  test("keeps a starter goal in the Assistant while navigating to Board", async ({ testPage }) => {
    await testPage.goto("/");
    const sidebar = testPage.getByTestId("app-sidebar");
    await expect(sidebar.getByTestId("sidebar-today")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-node-integrations")).toBeVisible();
    for (const section of ["needs-you-inbox", "coordinators", "canvases"]) {
      await expect(sidebar.getByTestId(`sidebar-node-${section}`)).toHaveCount(0);
    }
    await expect(testPage.getByTestId("today-inbox-link")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-node-automations")).toBeVisible();
    await expect(testPage.getByTestId("quick-chat-setup")).toHaveCount(0);
    await testPage.getByTestId("today-assistant").click();
    const starter = testPage.getByTestId("today-starter").first();
    await expect(starter).toBeVisible();
    const goal = await starter.innerText();
    await starter.click();
    const composer = testPage.getByTestId("task-description-input");
    await expect(composer).toHaveValue(goal);
    await testPage.keyboard.press("ControlOrMeta+Shift+q");
    await expect(testPage.getByTestId("assistant-panel")).toBeHidden();
    await new KanbanPage(testPage).openFromSidebar();
    await expect(testPage.getByTestId("assistant-panel")).toBeHidden();
    await testPage.getByTestId("sidebar-today").click();
    await testPage.getByTestId("today-assistant").click();
    await expect(composer).toHaveValue(goal);
  });

  test("opens a blocked task from Needs you and removes it after it resumes", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const task = await apiClient.seedTask(seedData.workspaceId, "Waiting for access", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      state: "BLOCKED",
    });
    await testPage.goto("/");
    const row = testPage
      .getByTestId("today-needs-you-list")
      .getByTestId("today-task-row")
      .filter({ hasText: "Waiting for access" });
    await expect(row).toContainText("Blocked");
    const today = testPage.getByTestId("sidebar-today");
    await expect(today).toContainText("1");
    await row.click();
    await expect(testPage).toHaveURL(new RegExp(task.task_id));
    await expect(testPage.getByTestId("task-thread-outcome")).toHaveAttribute(
      "data-state",
      "needs_you",
    );
    await expect(today).toContainText("1");
    await testPage.reload();
    await expect(today).toContainText("1");
    await apiClient.updateTaskState(task.task_id, "IN_PROGRESS");
    await expect(today).not.toContainText("1");
    await testPage.getByTestId("task-thread-back").click();
    await testPage.getByTestId("today-toggle-running").click();
    await expect(testPage.getByTestId("today-group-running")).toContainText("Waiting for access");
    await expect(row).toHaveCount(0);
    await expect(today).not.toContainText("1");
  });

  test("lists a task finished today and opens the change history", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);
    const task = await apiClient.createTask(seedData.workspaceId, "Today inbox finished task", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      description: "Adds the health endpoint. More detail follows.",
    });
    await apiClient.updateTaskState(task.id, "COMPLETED");

    await testPage.goto("/");
    await expect(testPage.getByTestId("today-inbox")).toBeVisible();
    await expect(testPage.getByTestId("task-description-input")).toHaveCount(0);

    const toggle = testPage.getByTestId("today-toggle-done");

    await toggle.click();
    const row = testPage.locator(`[data-testid=today-task-row][data-task-id="${task.id}"]`);
    await expect(row).toBeVisible();
    await expect(row).toContainText("Today inbox finished task");
    await expect(row).toContainText("Adds the health endpoint.");

    await testPage.getByTestId("today-change-history-link").click();
    await expect(testPage).toHaveURL(/\/today\/changes$/);
    await expect(testPage.getByTestId("change-history")).toBeVisible();

    await testPage.goBack();
    await toggle.click();
    await row.click();
    await expect(testPage).toHaveURL(new RegExp(task.id));
  });
});

test("history keeps the first page on retry and can undo an older change", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  const workflow = await apiClient.createWorkflow(seedData.workspaceId, "History test");
  await apiClient.createWorkflowStep(workflow.id, "First history stage", 0);
  await apiClient.createWorkflowStep(workflow.id, "Latest history stage", 1);
  let failNext = true;
  await testPage.route("**/workspaces/*/change-history*", async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("before") && failNext) {
      failNext = false;
      await route.fulfill({ status: 500, json: { error: "History unavailable" } });
      return;
    }
    url.searchParams.set("limit", "1");
    const response = await route.fetch({ url: url.toString() });
    await route.fulfill({ response });
  });
  await testPage.goto("/today/changes");
  const history = testPage.getByTestId("change-history");
  const rows = history.getByTestId("change-history-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Latest history stage");
  await history.getByTestId("change-history-more").click();
  const retry = history.getByRole("alert").getByRole("button");
  await expect(retry).toBeVisible();
  await expect(rows).toHaveCount(1);
  await retry.click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText("First history stage");
  await rows.nth(1).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(rows.nth(1).getByTestId("change-receipt")).toHaveAttribute("data-status", "undone");
  expect((await apiClient.listWorkflowSteps(workflow.id)).steps.map((step) => step.name)).toEqual([
    "Latest history stage",
  ]);
});

test("automation failures count the latest outcome once per automation", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  const create = (name: string) =>
    apiClient.seedAutomation({
      workspaceId: seedData.workspaceId,
      name,
      workflowId: seedData.workflowId,
      workflowStepId: seedData.startStepId,
    });
  const failed = await create("Broken sync");
  const idle = await create("No history");
  await apiClient.seedAutomationRun(failed.id, "failed");
  await apiClient.seedAutomationRun(failed.id, "failed");
  await testPage.goto("/");
  const failures = testPage.getByTestId("today-toggle-automations");
  const list = testPage.getByTestId("today-group-automations");
  await expect(failures).toContainText("1");
  await expect(list.getByRole("link").first()).toHaveAttribute("href", "/automations/" + failed.id);
  await failures.click();
  await expect(list).not.toContainText(idle.name);
  await list.getByRole("button", { name: "Show all automations" }).click();
  await expect(list).toContainText(idle.name);
  await apiClient.seedAutomationRun(failed.id, "succeeded");
  await testPage.reload();
  await expect(failures).toContainText("0");
  await failures.click();
  await expect(list).toContainText("No failed automations.");
});
