import { expect, test } from "../../fixtures/test-base";
import type { ApiClient } from "../../helpers/api-client";
import { waitForHttp } from "../../helpers/causal-waits";
import { KanbanPage } from "../../pages/kanban-page";
import { SessionPage } from "../../pages/session-page";

// Task relationship graph (docs/specs/tasks/requirements/task-relationship-graph.md).
// Topology: outside → a → b → c, with sibling d unordered, all children of parent.

type Seed = { workspaceId: string; workflowId: string; startStepId: string; repositoryId: string };

async function seedGraph(apiClient: ApiClient, seed: Seed) {
  const base = {
    workflow_id: seed.workflowId,
    workflow_step_id: seed.startStepId,
    repository_ids: [seed.repositoryId],
  };
  const parent = await apiClient.createTask(seed.workspaceId, "Graph parent", base);
  const outside = await apiClient.createTask(seed.workspaceId, "Graph outside", base);
  const child = (title: string, blockedBy?: string) =>
    apiClient.createTask(seed.workspaceId, title, {
      ...base,
      parent_id: parent.id,
      ...(blockedBy ? { blocked_by: [blockedBy], start_when_unblocked: false } : {}),
    });
  const a = await child("Graph A", outside.id);
  const b = await child("Graph B", a.id);
  const c = await child("Graph C", b.id);
  const d = await child("Graph D");
  return { parent, outside, a, b, c, d };
}

const node = (page: import("@playwright/test").Page, id: string) =>
  page.getByTestId(`task-graph-node-${id}`);

test.describe("Task graph", () => {
  test("Show in graph opens the board Graph view focused on that task", async ({
    testPage,
    apiClient,
    seedData,
    prCapture,
  }) => {
    const g = await seedGraph(apiClient, seedData);
    await testPage.emulateMedia({ colorScheme: "dark" });
    await testPage.goto(`/t/${g.a.id}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();
    await testPage.evaluate(() => localStorage.removeItem("kandev.onboarding.completed"));

    const row = session.sidebar
      .locator("[data-testid='sidebar-task-item']")
      .filter({ hasText: g.c.title });
    await row.click({ button: "right" });
    await testPage.getByTestId("task-context-show-in-graph").click();
    await expect(testPage).toHaveURL(new RegExp(`graphFocus=${g.c.id}`));
    const board = testPage.getByTestId("board-graph");
    await expect(board).toBeVisible();
    await expect(board.locator(".react-flow.dark")).toHaveCount(1);
    await expect(testPage.getByTestId("view-toggle-graph")).toHaveAttribute("data-state", "on");
    await expect(node(testPage, g.c.id).getByTestId("task-graph-node-card")).toHaveAttribute(
      "data-focused",
      "true",
    );

    await expect(testPage.getByRole("dialog", { name: "AI Agents" })).toHaveCount(0);
    expect(
      await testPage.evaluate(() => localStorage.getItem("kandev.onboarding.completed")),
    ).toBeNull();
    await prCapture.screenshot("graph-focused-from-sidebar", {
      caption: "Board Graph with the task selected from the sidebar in focus",
    });
    const kanban = new KanbanPage(testPage);
    await kanban.goto(seedData.workflowId);
    await testPage.getByTestId("view-toggle-kanban").click();
    await kanban.taskCard(g.d.id).click({ button: "right" });
    await testPage.getByTestId("task-context-show-in-graph").click();
    await expect(testPage).toHaveURL(new RegExp(`graphFocus=${g.d.id}`));
    await expect(node(testPage, g.d.id).getByTestId("task-graph-node-card")).toHaveAttribute(
      "data-focused",
      "true",
    );
  });

  test("the board Graph view frames subtasks by parent", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const g = await seedGraph(apiClient, seedData);
    const kanban = new KanbanPage(testPage);
    await kanban.goto(seedData.workflowId);
    await testPage.getByTestId("view-toggle-graph").click();
    const board = testPage.getByTestId("board-graph");
    await expect(board).toBeVisible();
    await expect(
      board.getByTestId("task-graph-frame").filter({ hasText: g.parent.title }),
    ).toHaveCount(1);
    await expect(node(testPage, g.a.id)).toBeVisible();
    await expect(node(testPage, g.outside.id)).toBeVisible();

    // Parallel steps: a and d share no ordering, so they band together.
    await board.getByTestId("task-graph-parallel-toggle").click();
    await expect(
      board.getByTestId("task-graph-frame").filter({ hasText: "can run in parallel" }),
    ).not.toHaveCount(0);
    // The re-laid-out cards are re-fitted into view.
    await expect(node(testPage, g.a.id)).toBeInViewport();
    await expect(
      board.getByTestId("task-graph-frame").filter({ hasText: g.parent.title }),
    ).toHaveCount(0);
    await board.getByTestId("task-graph-parallel-toggle").click();

    // A click selects; Open goes into the selected task.
    await node(testPage, g.b.id).click();
    await expect(board.getByTestId("board-graph-selection")).toContainText(g.b.title);
    await expect(testPage).not.toHaveURL(new RegExp(`/t/${g.b.id}`));
    await board.getByTestId("board-graph-open").click();
    await expect(testPage).toHaveURL(new RegExp(`/t/${g.b.id}`));

    // Double-clicking a node opens it directly.
    await kanban.goto(seedData.workflowId);
    await node(testPage, g.a.id).dblclick();
    await expect(testPage).toHaveURL(new RegExp(`/t/${g.a.id}`));
  });

  test("hides the entry point for a task without relations", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const lonely = await apiClient.createTask(seedData.workspaceId, "Graph lonely", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [seedData.repositoryId],
    });
    const subtaskCount = waitForHttp(
      testPage,
      "GET",
      new RegExp(`/tasks/${lonely.id}/subtask-count$`),
    );
    await testPage.goto(`/t/${lonely.id}`);
    await subtaskCount;
    await expect(testPage.getByTestId("task-graph-button")).toHaveCount(0);
  });
});
