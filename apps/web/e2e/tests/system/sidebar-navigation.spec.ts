import { test, expect } from "../../fixtures/test-base";
import {
  openSettingsPageFromSystemSetup,
  SYSTEM_SETUP_PATH,
  systemSetupRow,
} from "../../helpers/settings-menu";

const SYSTEM_ENTRIES: Array<{ href: string; label: string; title: string }> = [
  { href: "/settings/system/status", label: "Status", title: "Status" },
  { href: "/settings/system/data-storage", label: "Data & Logs", title: "Data & Logs" },
  { href: "/settings/system/storage", label: "Storage", title: "Storage" },
  { href: "/settings/system/feature-toggles", label: "Feature Toggles", title: "Feature Toggles" },
  { href: "/settings/system/updates", label: "Updates", title: "Updates" },
  { href: "/settings/system/about", label: "About", title: "About" },
];

test.describe("System Setup system pages", () => {
  test("System Setup lists each system page, which navigates correctly, and no standalone Changelog entry remains", async ({
    testPage,
  }) => {
    test.setTimeout(120_000);

    await testPage.goto(SYSTEM_SETUP_PATH);
    for (const entry of SYSTEM_ENTRIES) {
      await expect(systemSetupRow(testPage, entry.href)).toBeVisible();
    }

    // Standalone Changelog entry is NOT present, and neither are the merged
    // pages' old rows (Database, Backups, Logs, Licenses).
    await expect(testPage.locator('a[href="/settings/changelog"]')).toHaveCount(0);
    for (const gone of [
      "/settings/system/database",
      "/settings/system/backups",
      "/settings/system/logs",
      "/settings/system/licenses",
    ]) {
      await expect(testPage.locator(`a[href="${gone}"]`)).toHaveCount(0);
    }

    for (const entry of SYSTEM_ENTRIES) {
      await openSettingsPageFromSystemSetup(testPage, entry.href);
      await expect(testPage.getByTestId("system-page-title")).toHaveText(entry.title, {
        timeout: 10_000,
      });
    }
  });
});
