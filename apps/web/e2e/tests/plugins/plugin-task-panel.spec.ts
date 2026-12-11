/**
 * E2E: the plugin task panel / kanban Edit submenu / card indicator hooks
 * added by this task (docs/plans/plugins/PLUGIN-API.md's registerTaskPanel /
 * registerTaskMenuAction / the "task-card-indicators" slot).
 *
 * Uses the same real `plugin-fixture` gRPC plugin package as
 * `plugins.spec.ts` — see that file's header for how
 * apps/backend/.build/kandev-plugin-e2e-1.0.0.tar.gz is built
 * (`make -C apps/backend e2e-plugin-package`). The fixture's `ui/bundle.js`
 * registers a "Notes" task panel (mobile-enabled), a `task-card-indicators`
 * slot component, and an "edit"-group kanban menu action — see
 * apps/backend/cmd/plugin-fixture/fixture-package/ui/bundle.js.
 */
import { expect, test } from "../../fixtures/test-base";
import { installFixturePlugin, PLUGIN_ID } from "../../helpers/plugin-fixture";
import { KanbanPage } from "../../pages/kanban-page";
import type { ApiClient } from "../../helpers/api-client";

async function uninstallViaApi(apiClient: ApiClient): Promise<void> {
  await apiClient.rawRequest("DELETE", `/api/plugins/${PLUGIN_ID}`).catch(() => undefined);
}

test.describe("Plugins — task panel / kanban Edit submenu / card indicator", () => {
  test.afterEach(async ({ apiClient }) => {
    await uninstallViaApi(apiClient);
  });

  test("registerTaskMenuAction: the kanban card Edit item becomes a submenu, and the plugin action runs (AC9)", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);

    await installFixturePlugin(testPage);

    const seedTask = await apiClient.createTask(seedData.workspaceId, "Plugin edit menu task", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });
    await testPage.goto("/board");
    const kanban = new KanbanPage(testPage);
    await expect(kanban.board).toBeVisible({ timeout: 15_000 });

    await kanban.taskCard(seedTask.id).click({ button: "right" });
    const editSubmenu = testPage.getByTestId("kanban-edit-submenu");
    await expect(editSubmenu).toBeVisible();
    await editSubmenu.click();

    await expect(testPage.getByRole("menuitem", { name: "Edit task" })).toBeVisible();
    const pluginAction = testPage.getByRole("menuitem", { name: "Enhance notes" });
    await expect(pluginAction).toBeVisible();
    await pluginAction.click();

    await expect
      .poll(
        async () => {
          const res = await apiClient.rawRequest(
            "GET",
            `/api/plugins/${PLUGIN_ID}/user-state/task/${seedTask.id}/note`,
          );
          if (res.status !== 200) return null;
          const body = (await res.json()) as { value: string };
          return body.value;
        },
        { timeout: 10_000, intervals: [250, 500, 1000] },
      )
      .toBe("Enhanced via plugin action");

    await expect
      .poll(
        async () => {
          const res = await apiClient.rawRequest(
            "GET",
            `/api/plugins/${PLUGIN_ID}/user-state/task/${seedTask.id}/menu-presentation`,
          );
          if (res.status !== 200) return null;
          const body = (await res.json()) as { value: string };
          return body.value;
        },
        { timeout: 10_000, intervals: [250, 500, 1000] },
      )
      .toBe("desktop");
  });

  test("task-card-indicators slot renders the plugin's indicator on the kanban card (AC13)", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(60_000);

    await installFixturePlugin(testPage);

    const seedTask = await apiClient.createTask(
      seedData.workspaceId,
      "Plugin card indicator task",
      {
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
      },
    );
    await testPage.goto("/board");
    const kanban = new KanbanPage(testPage);
    await expect(kanban.board).toBeVisible({ timeout: 15_000 });

    const indicator = kanban.taskCard(seedTask.id).getByTestId("e2e-card-indicator");
    await expect(indicator).toBeVisible({ timeout: 15_000 });
    await expect(indicator).toHaveAttribute("data-task-id", seedTask.id);
  });
});
