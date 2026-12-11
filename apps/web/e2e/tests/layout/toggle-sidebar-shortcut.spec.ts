import { test, expect } from "../../fixtures/test-base";
import type { Page, Locator } from "@playwright/test";
import type { SeedData } from "../../fixtures/test-base";
import type { ApiClient } from "../../helpers/api-client";
import { waitForFiniteAnimations } from "../../helpers/animations";

// The TOGGLE_SIDEBAR shortcut lives on a global app-root listener (useAppShortcuts),
// so Cmd/Ctrl+B must collapse/expand the unified AppSidebar on every route — not
// just inside the dockview session editor. It is UNBOUND by default on this
// branch, so each test binds it to Cmd/Ctrl+B first (mirroring how a user would
// set it in Settings).

const MODIFIER = process.platform === "darwin" ? "Meta" : "Control";

/** Bind TOGGLE_SIDEBAR to Cmd/Ctrl+B (unbound by default) for the active user. */
async function bindToggleSidebar(apiClient: ApiClient, seedData: SeedData): Promise<void> {
  await apiClient.saveUserSettings({
    workspace_id: seedData.workspaceId,
    keyboard_shortcuts: {
      TOGGLE_SIDEBAR: { key: "b", modifiers: { ctrlOrCmd: true } },
    },
  });
}

/** Press Cmd/Ctrl+B and assert the AppSidebar's collapsed state flips both ways. */
async function expectShortcutTogglesSidebar(page: Page, sidebar: Locator): Promise<void> {
  await expect(sidebar).toBeVisible();
  // The shortcut is intentionally ignored while typing — clear focus first so a
  // page-autofocused input can't suppress it.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  const initial = (await sidebar.getAttribute("data-collapsed")) ?? "false";
  const flipped = initial === "true" ? "false" : "true";

  await page.keyboard.press(`${MODIFIER}+b`);
  await expect(sidebar).toHaveAttribute("data-collapsed", flipped);

  await page.keyboard.press(`${MODIFIER}+b`);
  await expect(sidebar).toHaveAttribute("data-collapsed", initial);
  // The collapsed state updates before the width transition completes. Wait
  // for that transition before a later measurement captures the next toggle.
  await waitForFiniteAnimations(sidebar);
}

test.describe("Toggle sidebar shortcut (global)", () => {
  test("toggles the AppSidebar on the Kanban board", async ({ testPage, apiClient, seedData }) => {
    await bindToggleSidebar(apiClient, seedData);
    await testPage.goto("/board");
    await expectShortcutTogglesSidebar(testPage, testPage.getByTestId("app-sidebar"));
  });

  test("toggles the AppSidebar on a Settings page", async ({ testPage, apiClient, seedData }) => {
    await bindToggleSidebar(apiClient, seedData);
    // A leaf, not the `/settings/preferences` prefix, which only redirects here.
    await testPage.goto("/settings/preferences/appearance");
    await expectShortcutTogglesSidebar(testPage, testPage.getByTestId("app-sidebar"));
  });
});
