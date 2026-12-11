import { test, expect } from "../../fixtures/test-base";
import { waitForAgentMessage } from "../../helpers/session";
import { SessionPage } from "../../pages/session-page";

function messageScript(content: string): string {
  const escaped = content.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n");
  return `e2e:message("${escaped}")`;
}

test.describe("mobile: Markdown math", () => {
  test("keeps wide display formulas in a local scroll region", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);

    const wideFormula = [
      "\\frac{a_1 + b_1 + c_1 + d_1}{e_1 + f_1 + g_1}",
      " + \\frac{a_2 + b_2 + c_2 + d_2}{e_2 + f_2 + g_2}",
      " + \\frac{a_3 + b_3 + c_3 + d_3}{e_3 + f_3 + g_3}",
      " + \\frac{a_4 + b_4 + c_4 + d_4}{e_4 + f_4 + g_4}",
      " + \\frac{a_5 + b_5 + c_5 + d_5}{e_5 + f_5 + g_5}",
    ].join("");
    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Mobile Markdown Math",
      seedData.agentProfileId,
      {
        description: messageScript(["Inline: $E = mc^2$", "", "$$", wideFormula, "$$"].join("\n")),
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
      },
    );

    if (!task.session_id) throw new Error("createTaskWithAgent did not return a session_id");
    await waitForAgentMessage(apiClient, task.session_id, "Inline:");

    await testPage.goto(`/t/${task.id}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();

    const chat = session.activeChat();
    const display = chat.locator(".katex-display");
    await expect(display).toBeVisible();
    await expect(chat.locator(".katex").first()).toBeVisible();

    const scrollMetrics = await display.evaluate((element) => {
      const maxScrollLeft = element.scrollWidth - element.clientWidth;
      element.scrollLeft = element.scrollWidth;
      return {
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        maxScrollLeft,
        scrollLeft: element.scrollLeft,
      };
    });
    expect(scrollMetrics.scrollWidth).toBeGreaterThan(scrollMetrics.clientWidth + 1);
    expect(scrollMetrics.maxScrollLeft).toBeGreaterThan(0);
    expect(scrollMetrics.scrollLeft).toBeGreaterThan(0);
    expect(await chat.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
      true,
    );
    expect(
      await testPage.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    ).toBe(true);
  });
});
