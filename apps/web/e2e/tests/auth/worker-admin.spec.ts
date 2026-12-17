import { expect } from "@playwright/test";
import path from "node:path";
import { backendFixture as test } from "../../fixtures/backend";
import { setupAdmin } from "../../helpers/auth";

test.beforeAll(async ({ backend }) => {
  await backend.restart({
    KANDEV_FEATURES_AUTH: "true",
    KANDEV_DATABASE_PATH: path.join(backend.tmpDir, "worker-admin.db"),
  });
});
test.afterAll(async ({ backend }) => {
  await backend.restart();
});
test("reviews the fingerprint and manages a paired machine on desktop and phone", async ({
  browser,
  backend,
}) => {
  const context = await browser.newContext({ baseURL: backend.frontendUrl });
  try {
    await setupAdmin(context, backend.baseUrl, {
      email: "workers@e2e.dev",
      password: "adminpass123",
    });
    const page = await context.newPage();
    const pending = {
      id: "invite",
      fingerprint: "abcd".repeat(16),
      name: "studio",
      expires: Math.floor(Date.now() / 1000) + 600,
    };
    let mode = "available";
    let paired = false;
    let revoked = false;
    let invited = false;
    await page.route("**/api/v1/workspaces/*/workers**", async (route) => {
      const request = route.request();
      const action = new URL(request.url()).pathname.split("/").pop();
      if (request.method() === "POST") {
        expect(request.headers()["x-kandev-worker-admin"]).toBe("1");
        if (action === "setup") mode = "ready";
        if (action === "invite") invited = true;
        if (action === "approve") {
          expect(request.postDataJSON()).toEqual({
            id: pending.id,
            fingerprint: pending.fingerprint,
          });
          paired = true;
          invited = false;
        }
        if (action === "revoke") revoked = true;
      }
      await route.fulfill({
        json: {
          mode,
          command: "test",
          pending: invited ? pending : undefined,
          devices: paired
            ? [
                {
                  name: "studio",
                  id: "machine",
                  profile: "profile",
                  state: revoked ? "revoked" : "online",
                },
              ]
            : [],
        },
      });
    });
    await page.goto("/settings/workers");
    await page.getByText(/Installation guide · Linux/).click();
    await page.getByRole("button", { name: "WSL2" }).click();
    await expect(page.getByText(/Closing the distribution/)).toBeVisible();
    await page.getByRole("button", { name: "Enable built-in workers" }).click();
    await page.getByRole("button", { name: "Add worker" }).click();
    await page.setViewportSize({ width: 360, height: 760 });
    await expect(page.getByText(pending.fingerprint)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await page.getByRole("button", { name: "Fingerprints match, pair" }).click();
    await expect(page.getByText("Online", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Revoke access" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Revoke access" }).click();
    await expect(page.getByText("Revoked", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
