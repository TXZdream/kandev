import { expect, type APIResponse, type Page } from "@playwright/test";
import path from "node:path";
import { backendFixture as test } from "../../fixtures/backend";
import { acceptInvite, createInviteToken, setupAdmin } from "../../helpers/auth";

async function createdId(response: APIResponse) {
  expect(response.ok(), await response.text()).toBeTruthy();
  const { id } = (await response.json()) as { id: string };
  expect(id).toBeTruthy();
  return id;
}

async function openHistory(page: Page, frontend: string, workspace: string) {
  await page.addInitScript(() => localStorage.setItem("kandev.onboarding.completed", "true"));
  await page.goto(`${frontend}/today/changes?workspaceId=${workspace}`);
  const row = page.getByTestId("change-history-row").filter({ hasText: "Release checkpoint" });
  await expect(row).toBeVisible({ timeout: 15000 });
  return row;
}

test.afterEach(async ({ backend }) => {
  await backend.restart();
});

test("shared history attributes edits and checks Undo against the current user", async ({
  backend,
  browser,
  page,
}) => {
  test.setTimeout(90_000);
  await backend.restart({
    KANDEV_FEATURES_AUTH: "true",
    KANDEV_DATABASE_PATH: path.join(backend.tmpDir, "history-roles.db"),
  });
  const owner = page.context();
  const base = backend.baseUrl;
  const api = `${base}/api/v1`;
  const reader = await browser.newContext({ baseURL: backend.frontendUrl });
  try {
    await setupAdmin(owner, base, {
      email: "owner@history.test",
      password: "history-admin123",
      displayName: "Owner",
    });
    const viewer = {
      email: "reader@history.test",
      password: "history-reader123",
      displayName: "Reader",
    };
    await acceptInvite(
      reader,
      base,
      await createInviteToken(owner, base, { email: viewer.email }),
      viewer,
    );
    const { users } = (await (await owner.request.get(`${api}/users/directory`)).json()) as {
      users: Array<{ id: string; display_name: string }>;
    };
    const readerId = users.find((u) => u.display_name === viewer.displayName)?.id;
    expect(readerId).toBeTruthy();
    const workspace = await createdId(
      await owner.request.post(`${api}/workspaces`, { data: { name: "Shared history" } }),
    );
    const membership = await owner.request.put(
      `${api}/workspaces/${workspace}/members/${readerId}`,
      { data: { role: "viewer" } },
    );
    expect(membership.ok(), await membership.text()).toBeTruthy();
    const workflow = await createdId(
      await owner.request.post(`${api}/workflows`, {
        data: { workspace_id: workspace, name: "Delivery" },
      }),
    );
    const step = await createdId(
      await owner.request.post(`${api}/workflow/steps`, {
        data: { workflow_id: workflow, name: "Release checkpoint", position: 0 },
      }),
    );
    const steps = async () => {
      const response = await owner.request.get(`${api}/workflows/${workflow}/workflow/steps`);
      expect(response.ok()).toBeTruthy();
      return ((await response.json()).steps ?? []).map((s: { id: string }) => s.id);
    };
    const readerPage = await reader.newPage();
    const row = await openHistory(readerPage, backend.frontendUrl, workspace);
    const undo = { name: "Undo", exact: true };
    const denied = readerPage.waitForResponse((r) => r.url().endsWith("/undo"));
    await row.getByRole("button", undo).click();
    const result = await denied;
    expect(result.status(), await result.text()).toBe(403);
    expect(await steps()).toContain(step);
    await expect(row).toContainText("Changed by another member");
    await expect(row.getByRole("status")).toContainText("permission");
    const mine = await openHistory(page, backend.frontendUrl, workspace);
    await expect(mine).toContainText("Changed by you");
    await mine.getByRole("button", undo).click();
    await expect(mine.getByTestId("change-receipt")).toHaveAttribute("data-status", "undone");
    expect(await steps()).not.toContain(step);
  } finally {
    await reader.close();
  }
});
