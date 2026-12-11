import { test, expect, type SeedData } from "../../fixtures/test-base";
import type { ApiClient } from "../../helpers/api-client";
import { waitForAgentMessage } from "../../helpers/session";
import { SessionPage } from "../../pages/session-page";
import type { Page } from "@playwright/test";

function messageScript(content: string): string {
  const escaped = content.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n");
  return `e2e:message("${escaped}")`;
}

async function openScriptedTask(
  testPage: Page,
  apiClient: ApiClient,
  seedData: SeedData,
  title: string,
  content: string,
): Promise<SessionPage> {
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    title,
    seedData.agentProfileId,
    {
      description: messageScript(content),
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [seedData.repositoryId],
    },
  );

  if (!task.session_id) throw new Error("createTaskWithAgent did not return a session_id");
  await waitForAgentMessage(apiClient, task.session_id, content.split("\n", 1)[0]);

  await testPage.goto(`/t/${task.id}`);
  const session = new SessionPage(testPage);
  await session.waitForLoad();
  return session;
}

test.describe("Markdown math", () => {
  test.describe.configure({ retries: 1, timeout: 120_000 });

  for (const theme of ["light", "dark"] as const) {
    test(`renders chat formulas, currency, and invalid TeX safely in ${theme} theme`, async ({
      testPage,
      apiClient,
      seedData,
    }) => {
      await testPage.addInitScript((value) => localStorage.setItem("theme", value), theme);
      const session = await openScriptedTask(
        testPage,
        apiClient,
        seedData,
        `Markdown Math Chat ${theme}`,
        [
          "Energy: $E = mc^2$",
          "",
          "$$\\frac{a}{b}$$",
          "",
          "$$",
          "\\frac{a + b}{c + d}",
          "$$",
          "",
          "Cost: $100 and $200",
          "",
          "Before $\\notARealCommand$ after",
        ].join("\n"),
      );

      await expect(testPage.locator("html")).toHaveClass(new RegExp(`(^|\\s)${theme}(\\s|$)`));
      const chat = session.activeChat();
      await expect(chat.locator(".katex").first()).toBeVisible();
      await expect(chat.locator(".katex-display")).toHaveCount(2);
      await expect(chat.locator("math").first()).toBeVisible();
      await expect(chat.getByText("Cost: $100 and $200", { exact: true })).toBeVisible();
      const invalidFormula = chat.locator(".markdown-body").filter({ hasText: "Before" }).last();
      await expect(invalidFormula).toContainText("Before");
      await expect(invalidFormula).toContainText("after");
      await expect(chat.locator("script")).toHaveCount(0);

      const mathLayout = await chat
        .locator(".katex-display")
        .first()
        .evaluate((element) => {
          const katex = element.querySelector<HTMLElement>(".katex");
          const base = element.querySelector<HTMLElement>(".base");
          return {
            baseDisplay: base ? getComputedStyle(base).display : null,
            basePosition: base ? getComputedStyle(base).position : null,
            baseWhiteSpace: base ? getComputedStyle(base).whiteSpace : null,
            displayOverflow: getComputedStyle(element).overflowX,
            katexFont: katex ? getComputedStyle(katex).fontFamily : null,
          };
        });
      expect(mathLayout).toMatchObject({
        baseDisplay: "inline-block",
        basePosition: "relative",
        baseWhiteSpace: "nowrap",
        displayOverflow: "auto",
      });
      expect(mathLayout.katexFont).toContain("KaTeX_Main");

      const katexFontLoaded = await testPage.evaluate(async () => {
        await document.fonts.ready;
        return Array.from(document.fonts).some(
          (font) => font.family === "KaTeX_Main" && font.status === "loaded",
        );
      });
      expect(katexFontLoaded).toBe(true);
    });
  }
});
