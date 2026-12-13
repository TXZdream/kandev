import { expect, type Locator, type Page } from "@playwright/test";
/** System Setup: the page that indexes every settings page and hosts settings search. */
export const SYSTEM_SETUP_PATH = "/system-setup";
export const SYSTEM_SETUP_TESTID = "system-setup";

/** The System Setup row that links to `href`. */
export function systemSetupRow(page: Page, href: string): Locator {
  return page.locator(`[data-testid="system-setup-row"][data-href="${href}"]`);
}

/** Open System Setup and return its settings search box. */
export async function openSettingsSearch(page: Page): Promise<Locator> {
  await page.goto(SYSTEM_SETUP_PATH);
  const search = page
    .getByTestId(SYSTEM_SETUP_TESTID)
    .getByRole("searchbox", { name: "Search settings" });
  await expect(search).toBeVisible();
  return search;
}

/** Reach a settings page the way a user does: through its System Setup row. */
export async function openSettingsPageFromSystemSetup(page: Page, href: string): Promise<void> {
  await page.goto(SYSTEM_SETUP_PATH);
  await systemSetupRow(page, href).click();
  await expect(page).toHaveURL(new RegExp(`${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
}

/** From an open settings page, go back to System Setup and open another page without a reload. */
export async function leaveForSettingsPage(page: Page, hrefPrefix: string): Promise<void> {
  await page.getByRole("link", { name: "System Setup", exact: true }).click();
  const setup = page.getByTestId(SYSTEM_SETUP_TESTID);
  await setup.locator(`a[href^="${hrefPrefix}"]`).first().click();
}
