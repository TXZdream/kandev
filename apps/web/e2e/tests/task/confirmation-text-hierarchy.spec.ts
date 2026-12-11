import { expect, test } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";
import { waitForFiniteAnimations } from "../../helpers/animations";
import { SessionPage } from "../../pages/session-page";

test.describe("Touch tablet archive boundary", () => {
  test.use({ hasTouch: true, viewport: { width: 768, height: 1024 } });

  test("retains the tablet inline confirmation at 768px", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const title = "Tablet archive stays inline";
    const task = await apiClient.seedTask(seedData.workspaceId, title, {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });
    await testPage.goto(`/t/${task.task_id}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();
    expect(await testPage.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    const row = testPage.getByTestId("sidebar-task-item").filter({ hasText: title });
    await row.click({ button: "right" });
    await testPage.getByRole("menuitem", { name: "Archive", exact: true }).click();
    const inline = row.getByTestId("task-archive-inline-confirmation");
    await expect(inline).toBeVisible();
    await expect(testPage.getByTestId("mobile-action-confirmation")).toHaveCount(0);
    await inline.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(inline).toHaveCount(0);
    await expect(row).toBeVisible();
  });
});

test.describe("Desktop confirmation text hierarchy", () => {
  // @covers AC-UI-SURFACE-TEXT-HIERARCHY-001.1, AC-UI-SURFACE-TEXT-HIERARCHY-001.2
  // @covers AC-UI-SURFACE-TEXT-HIERARCHY-001.3, AC-UI-SURFACE-TEXT-HIERARCHY-001.5
  // @covers AC-UI-TASK-CLEANUP-CONFIRMATION-001.5, AC-UI-TASK-CLEANUP-CONFIRMATION-001.6
  // @covers AC-UI-TASK-CLEANUP-CONFIRMATION-001.7
  test("keeps the fine-pointer archive popover wide and the sidebar row stable", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await testPage.setViewportSize({ width: 900, height: 700 });
    const title = "Desktop archive popover geometry target";
    const task = await apiClient.seedTask(seedData.workspaceId, title, {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });

    await testPage.goto(`/t/${task.task_id}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();
    const taskRow = session.sidebarTaskItem(title);
    await expect(taskRow).toBeVisible();
    const heightBefore = await taskRow.evaluate(
      (element) => element.getBoundingClientRect().height,
    );

    await session.openSidebarMenuAndClick(title, "Archive");
    const popover = testPage.getByTestId("task-archive-confirm-popover");
    await expect(popover).toBeVisible();
    await waitForFiniteAnimations(popover);

    const popoverDescription = popover.locator('[data-slot="popover-description"]');
    await expect(popoverDescription).toBeVisible();
    await expect(popoverDescription).toHaveCSS("text-wrap", "pretty");
    const [heightOpen, popoverBox, viewport] = await Promise.all([
      taskRow.evaluate((element) => element.getBoundingClientRect().height),
      popover.boundingBox(),
      testPage.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight })),
    ]);
    if (!popoverBox) throw new Error("desktop archive popover has no rendered layout box");

    expect(heightOpen).toBeCloseTo(heightBefore, 3);
    expect(popoverBox.width).toBeGreaterThan(256);
    expect(popoverBox.x).toBeGreaterThanOrEqual(0);
    expect(popoverBox.x + popoverBox.width).toBeLessThanOrEqual(viewport.width);
    expect(popoverBox.y).toBeGreaterThanOrEqual(0);
    expect(popoverBox.y + popoverBox.height).toBeLessThanOrEqual(viewport.height);
    await assertNoDocumentHorizontalOverflow(testPage, "desktop archive popover");

    await popover.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(popover).toBeHidden();
    const heightAfter = await taskRow.evaluate((element) => element.getBoundingClientRect().height);
    expect(heightAfter).toBeCloseTo(heightBefore, 3);
  });
});
