import { type Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test-base";
import type { SeedData } from "../../fixtures/test-base";
import type { ApiClient } from "../../helpers/api-client";
import { SessionPage } from "../../pages/session-page";

async function seedTaskWithSession(
  testPage: Page,
  apiClient: ApiClient,
  seedData: SeedData,
  title: string,
): Promise<SessionPage> {
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    title,
    seedData.agentProfileId,
    {
      description: "/e2e:simple-message",
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [seedData.repositoryId],
    },
  );

  if (!task.session_id) throw new Error("createTaskWithAgent did not return a session_id");

  await testPage.goto(`/t/${task.id}`);

  const session = new SessionPage(testPage);
  await session.waitForLoad();
  // The auto-started mock agent can finish its turn before the client's WS
  // subscription registers, so a raw idleInput() visibility wait loses that
  // race. waitForChatIdle reloads once to re-derive state from SSR.
  await session.waitForChatIdle();

  return session;
}

test.describe("Dockview repository scripts in + menu", () => {
  test.describe.configure({ retries: 1 });

  test("header run script dropdown shows reasonable script names and commands", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await apiClient.createRepositoryScript(
      seedData.repositoryId,
      "Windows",
      "flutter run -d windows",
      0,
    );

    await seedTaskWithSession(testPage, apiClient, seedData, "Readable Script Menu");
    await testPage.getByRole("button", { name: "Run script" }).click();

    const menu = testPage.locator('[data-slot="dropdown-menu-content"]:visible');
    await expect(menu).toHaveCount(1);
    await expect(menu).toBeVisible();
    const menuBox = await menu.boundingBox();
    expect(menuBox?.width).toBeGreaterThanOrEqual(260);
    expect(menuBox?.width).toBeLessThanOrEqual(320);

    const item = testPage
      .getByRole("menuitem")
      .filter({ hasText: "Windows" })
      .filter({ hasText: "flutter run -d windows" });
    await expect(item).toHaveCount(1);
    await expect(item).toBeVisible();

    const clippedText = await item.evaluate((element) =>
      Array.from(element.querySelectorAll("span"))
        .filter((span) =>
          ["Windows", "flutter run -d windows"].includes(span.textContent?.trim() ?? ""),
        )
        .filter((span) => span.scrollWidth > span.clientWidth + 1)
        .map((span) => span.textContent?.trim()),
    );
    expect(clippedText).toEqual([]);
  });

  test("header run script dropdown caps long script previews", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await apiClient.createRepositoryScript(
      seedData.repositoryId,
      "Start desktop target",
      "set -e\nflutter clean\nflutter pub get\nflutter run -d windows --dart-define=ENV=local",
      0,
    );

    await seedTaskWithSession(testPage, apiClient, seedData, "Compact Script Preview");
    await testPage.getByRole("button", { name: "Run script" }).click();

    const item = testPage.getByRole("menuitem").filter({ hasText: "Start desktop target" });
    await expect(item).toHaveCount(1);
    await expect(item).toBeVisible();

    const metrics = await item.evaluate((element) => {
      const commandSpan = Array.from(element.querySelectorAll("span")).find(
        (span) => span.children.length === 0 && span.textContent?.includes("flutter clean"),
      );
      if (!commandSpan) {
        throw new Error("Expected command preview span");
      }
      const style = window.getComputedStyle(commandSpan);
      return {
        commandClientHeight: commandSpan.clientHeight,
        commandScrollHeight: commandSpan.scrollHeight,
        commandWhiteSpace: style.whiteSpace,
        itemHeight: element.getBoundingClientRect().height,
      };
    });
    expect(metrics.commandWhiteSpace).toBe("nowrap");
    expect(metrics.commandScrollHeight).toBeLessThanOrEqual(metrics.commandClientHeight + 1);
    expect(metrics.itemHeight).toBeLessThanOrEqual(44);
  });
});
