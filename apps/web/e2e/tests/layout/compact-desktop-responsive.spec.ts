import { test, expect } from "../../fixtures/test-base";
import { useRegularMode } from "../../helpers/regular-mode";
import { KanbanPage } from "../../pages/kanban-page";

const COMPACT_DESKTOP_VIEWPORT = { width: 900, height: 800 };

// Exercises the regular task-create dialog (New Task in the sidebar); run with office off.
useRegularMode();

test.describe("compact desktop responsive layout", () => {
  test.afterEach(async ({ apiClient }) => {
    await apiClient.rawRequest("PATCH", "/api/v1/user/settings", {
      app_status_bar_enabled: false,
    });
  });

  test("kanban windows readable desktop lanes without leaking subtask hierarchy", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await testPage.setViewportSize(COMPACT_DESKTOP_VIEWPORT);
    const { settings } = await apiClient.getUserSettings();
    const workflowFilterId = settings.workflow_filter_id ?? "";
    const hiddenSteps =
      (settings.kanban_hidden_step_ids as Record<string, string[]> | undefined) ?? {};
    const autoHideWorkflows =
      (settings.workflow_ids_with_auto_hide_empty_steps as string[] | undefined) ?? [];
    const visibleHiddenSteps = { ...hiddenSteps };
    delete visibleHiddenSteps[seedData.workflowId];

    const laneTasks: Array<{ taskId: string; stepId: string }> = [];
    for (const step of seedData.steps) {
      const task = await apiClient.createTask(seedData.workspaceId, `Compact ${step.name}`, {
        workflow_id: seedData.workflowId,
        workflow_step_id: step.id,
      });
      laneTasks.push({ taskId: task.id, stepId: step.id });
    }
    await expect
      .poll(
        async () => {
          const { tasks } = await apiClient.listTasks(seedData.workspaceId);
          return seedData.steps.every((step) =>
            tasks.some((task) => task.workflow_step_id === step.id),
          );
        },
        { timeout: 30_000, message: "Waiting for one task in every workflow step" },
      )
      .toBe(true);
    const parent = await apiClient.createTask(
      seedData.workspaceId,
      "A deliberately long parent task title in compact kanban card",
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
      },
    );
    const child = await apiClient.createTask(seedData.workspaceId, "Compact child", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      parent_id: parent.id,
    });

    await apiClient.saveUserSettings({
      workspace_id: seedData.workspaceId,
      workflow_filter_id: seedData.workflowId,
      kanban_hidden_step_ids: visibleHiddenSteps,
      workflow_ids_with_auto_hide_empty_steps: autoHideWorkflows.filter(
        (workflowId) => workflowId !== seedData.workflowId,
      ),
    });

    try {
      const kanban = new KanbanPage(testPage);
      await kanban.goto();

      const desktopLayout = testPage.getByTestId("desktop-kanban-layout");
      await expect(desktopLayout).toHaveCount(1);
      await expect(desktopLayout).toBeVisible();
      await expect(testPage.getByTestId("desktop-kanban-stage-navigator")).toHaveCount(0);
      await expect(testPage.getByTestId("tablet-kanban-layout")).toHaveCount(0);
      await expect(testPage.getByTestId("mobile-kanban-layout")).toHaveCount(0);
      await expect(testPage.getByRole("button", { name: "Open menu" })).toHaveCount(0);

      await expect(testPage.getByPlaceholder("Search tasks...")).toBeVisible();
      await expect(kanban.createTaskButton).toBeVisible();
      await expect(testPage.getByRole("button", { name: "Assistant" })).toBeVisible();
      await expect(kanban.viewTogglePipeline).toBeVisible();

      for (const laneTask of laneTasks) {
        await expect(kanban.taskCard(laneTask.taskId)).toBeVisible({ timeout: 15_000 });
        await expect(kanban.columnByStepId(laneTask.stepId)).toBeAttached({ timeout: 15_000 });
      }
      for (const step of seedData.steps) {
        await expect(kanban.columnByStepId(step.id)).toBeAttached({ timeout: 15_000 });
      }
      const firstColumnBox = await kanban.columnByStepId(seedData.steps[0].id).boundingBox();
      expect(firstColumnBox).not.toBeNull();
      expect(firstColumnBox!.width).toBeGreaterThanOrEqual(280);

      const scrollWindow = testPage.getByTestId("desktop-kanban-scroll-window");
      await expect(scrollWindow).toBeVisible();
      await scrollWindow.evaluate((element) => {
        element.scrollLeft = element.scrollWidth;
      });
      const lastStep = seedData.steps.at(-1);
      expect(lastStep).toBeDefined();
      await expect(kanban.columnByStepId(lastStep!.id)).toBeInViewport();

      const relationship = kanban.taskCard(child.id).getByTestId("task-parent-relationship");
      const [cardBox, relationshipBox] = await Promise.all([
        kanban.taskCard(child.id).boundingBox(),
        relationship.boundingBox(),
      ]);
      expect(cardBox).not.toBeNull();
      expect(relationshipBox).not.toBeNull();
      expect(relationshipBox!.x).toBeGreaterThanOrEqual(cardBox!.x);
      expect(relationshipBox!.x + relationshipBox!.width).toBeLessThanOrEqual(
        cardBox!.x + cardBox!.width,
      );
      await expect(relationship).toHaveAttribute("title", /deliberately long parent task title/);
      await expect
        .poll(() => testPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true);

      await testPage.setViewportSize({ width: 1600, height: 800 });
      await expect(testPage.getByTestId("desktop-kanban-stage-navigator")).toHaveCount(0);

      // Below the 768px sidebar boundary the board uses mobile composition; the
      // tablet layout is a coarse-pointer fallback and is not reachable here.
      await testPage.setViewportSize({ width: 700, height: 800 });
      await expect(testPage.getByTestId("mobile-kanban-layout")).toBeVisible();
      await expect(testPage.getByTestId("desktop-kanban-stage-navigator")).toHaveCount(0);
    } finally {
      await apiClient.saveUserSettings({
        workspace_id: seedData.workspaceId,
        workflow_filter_id: workflowFilterId,
        kanban_hidden_step_ids: hiddenSteps,
        workflow_ids_with_auto_hide_empty_steps: autoHideWorkflows,
      });
    }
  });
});
