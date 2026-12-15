import { expect, type Page } from "@playwright/test";

/** Opens a task tool from the Task Thread Panels menu in its side sheet. */
export async function openTaskPanel(page: Page, panelId: string) {
  await page.getByTestId("task-thread-panels").click();
  await page.getByTestId(`task-thread-panel-${panelId}`).click();
  const sheet = page.getByTestId("task-thread-panel-sheet");
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function closeTaskPanel(page: Page) {
  await page.getByTestId("task-thread-panel-sheet-close").click();
  await expect(page.getByTestId("task-thread-panel-sheet")).toHaveCount(0);
}
