import { devices, expect } from "@playwright/test";
import path from "node:path";
import { backendFixture as test } from "../../fixtures/backend";
import { setupAdmin } from "../../helpers/auth";
import { GATING_ADMIN } from "./data-storage-gating-helpers";

export function testWorkerDiscovery(phone: boolean) {
  test("worker locations share a card and preserve independent login states", async ({
    backend,
    browser,
  }) => {
    await backend.restart({
      KANDEV_FEATURES_AUTH: "true",
      KANDEV_DATABASE_PATH: path.join(backend.tmpDir, "worker-agents.db"),
    });
    const context = await browser.newContext({
      ...(phone ? devices["Pixel 5"] : devices["Desktop Chrome"]),
      baseURL: backend.frontendUrl,
    });
    try {
      await setupAdmin(context, backend.baseUrl, GATING_ADMIN);
      const page = await context.newPage();
      if (phone) await page.setViewportSize({ width: 360, height: 780 });
      const device = {
        id: "studio",
        profile: "profile",
        name: "Studio",
        native: true,
        linked: true,
        state: "online",
        agents: ["antigravity-acp"],
      };
      let waiting = false;
      await page.route("**/api/v1/workspaces/*/workers**", async (route) => {
        const request = route.request();
        if (request.method() === "GET") {
          await route.fulfill({
            json: {
              mode: "ready",
              devices: [
                device,
                { ...device, id: "offline", profile: "other", name: "Lab", state: "offline" },
              ],
            },
          });
          return;
        }
        const body = request.postDataJSON();
        expect(body.id).toBe("profile");
        expect(body.agent).toBe("agy");
        if (body.operation === "login") waiting = true;
        if (body.operation === "cancel") waiting = false;
        await route.fulfill({
          json: waiting
            ? {
                state: "waiting",
                attempt: "a".repeat(64),
                expires: Math.floor(Date.now() / 1000) + 300,
              }
            : { state: "signed_out" },
        });
      });
      await page.goto("/settings/agents");
      const card = page.getByTestId("agent-group-antigravity-acp");
      await expect(card).toHaveCount(1);
      const rows = card.getByTestId("worker-location-antigravity-acp");
      await expect(rows).toHaveCount(2);
      await expect(rows.last()).toContainText("Offline");
      await expect(rows.last().getByRole("button")).toHaveCount(0);
      await rows.first().getByRole("button", { name: "Sign in", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.locator("textarea")).toHaveValue(/kandev-worker login/);
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(rows.first()).toContainText("Signed out");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    } finally {
      await context.close();
      await backend.restart();
    }
  });
}
