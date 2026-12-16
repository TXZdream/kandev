import { expect, type Page } from "@playwright/test";
import { waitForHttp } from "../../helpers/causal-waits";

export async function confirmCanvasAction(
  page: Page,
  title: string,
  action: "Create canvas" | "Publish canvas",
) {
  const card = page
    .getByTestId("task-thread-decisions")
    .getByTestId("confirmation-card")
    .filter({ hasText: title })
    .filter({ hasText: action });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const completed = waitForHttp(page, "POST", /\/holds\/[^/]+\/confirm$/);
  await card.getByTestId("hold-confirm").click();
  const response = await completed;
  expect(await response.json()).toMatchObject({ hold: { status: "confirmed" } });
  await expect(card).toHaveCount(0, { timeout: 30_000 });
}
