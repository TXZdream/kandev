// Routing: /t/{taskId}. File starts with "mobile-" so it runs on the
// mobile-chrome Playwright project (Pixel 5 emulation) — see
// mobile-file-viewer.spec.ts's header for the convention.
//
// E2E: a mobileEnabled task panel (registerTaskPanel) gets a phone
// bottom-nav entry, and selecting it renders the plugin's Component
// full-width in the mobile panel area (AC7). Uses the same real
// `plugin-fixture` package as plugin-task-panel.spec.ts.
import { expect, test } from "../../fixtures/test-base";
import { installFixturePlugin, PLUGIN_ID } from "../../helpers/plugin-fixture";
import { MobileKanbanPage } from "../../pages/mobile-kanban-page";

test.describe("Mobile plugin task panel", () => {
  test.afterEach(async ({ apiClient }) => {
    await apiClient.rawRequest("DELETE", `/api/plugins/${PLUGIN_ID}`).catch(() => undefined);
  });

  test("passes mobile presentation to the kanban plugin action", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);

    await installFixturePlugin(testPage);

    const task = await apiClient.createTask(seedData.workspaceId, "Mobile plugin menu task", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });
    const mobile = new MobileKanbanPage(testPage);
    await mobile.goto();
    await mobile.taskCard(task.id).getByRole("button", { name: "More options" }).click();

    const menu = testPage.locator('[data-slot="dropdown-menu-content"]:visible');
    await menu.getByRole("menuitem", { name: "Edit", exact: true }).click();
    await testPage.getByRole("menuitem", { name: "Enhance notes" }).click();

    await expect
      .poll(
        async () => {
          const res = await apiClient.rawRequest(
            "GET",
            `/api/plugins/${PLUGIN_ID}/user-state/task/${task.id}/menu-presentation`,
          );
          if (res.status !== 200) return null;
          const body = (await res.json()) as { value: string };
          return body.value;
        },
        { timeout: 10_000, intervals: [250, 500, 1000] },
      )
      .toBe("mobile");
  });

  test("opens and selects a primary plugin submenu by touch", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);

    await installFixturePlugin(testPage);

    const task = await apiClient.createTask(seedData.workspaceId, "Mobile plugin submenu task", {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });
    const mobile = new MobileKanbanPage(testPage);
    await mobile.goto();
    await mobile.taskCard(task.id).getByRole("button", { name: "More options" }).tap();

    const menu = testPage.locator('[data-slot="dropdown-menu-content"]:visible');
    const submenu = menu.getByRole("menuitem", { name: "Task shortcuts", exact: true });
    await expect(submenu).toBeVisible();

    await submenu.tap();
    const child = testPage.getByRole("menuitem", { name: "Record menu presentation", exact: true });
    await expect(child).toBeVisible();
    await child.tap();

    await expect
      .poll(
        async () => {
          const res = await apiClient.rawRequest(
            "GET",
            `/api/plugins/${PLUGIN_ID}/user-state/task/${task.id}/primary-submenu-presentation`,
          );
          if (res.status !== 200) return null;
          const body = (await res.json()) as { value: string };
          return body.value;
        },
        { timeout: 10_000, intervals: [250, 500, 1000] },
      )
      .toBe("mobile");
  });
});
