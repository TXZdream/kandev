import { test, expect } from "../../fixtures/test-base";
import { waitForSessionDone } from "../../helpers/session";
import { SessionPage } from "../../pages/session-page";

const PROMPT_NAME = "e2e-new-agent-prompt";

/**
 * Tests for the New Session Dialog UI flow.
 * Verifies that creating a second session via the + menu works end-to-end:
 * dialog opens, environment info is shown, session is created, and a new tab appears.
 */
test.describe("New session dialog", () => {
  test.afterEach(async ({ apiClient }) => {
    const { prompts } = await apiClient.listPrompts();
    for (const prompt of prompts) {
      if (!prompt.builtin && prompt.name === PROMPT_NAME) {
        await apiClient.deletePrompt(prompt.id);
      }
    }
  });

  test("completed sessions show Resume and New Agent actions", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);

    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Completed Session New Agent Task",
      seedData.agentProfileId,
      {
        description: "/e2e:simple-message",
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
      },
    );
    if (!task.session_id) throw new Error("createTaskWithAgent did not return a session_id");

    await waitForSessionDone(apiClient, task.id, task.session_id, "Waiting for first session");
    await apiClient.seedTaskSession(task.id, {
      state: "COMPLETED",
      sessionId: task.session_id,
      agentProfileId: seedData.agentProfileId,
      completedAt: new Date().toISOString(),
    });
    await expect
      .poll(async () => {
        const { sessions } = await apiClient.listTaskSessions(task.id);
        return sessions.find((session) => session.id === task.session_id)?.state;
      })
      .toBe("COMPLETED");

    await testPage.goto(`/t/${task.id}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();

    await expect(session.completedSessionBanner()).toBeVisible({ timeout: 15_000 });
    await expect(session.completedSessionNewAgentButton()).toHaveText("New Agent");
    await expect(session.activeChat().locator(".tiptap.ProseMirror")).not.toBeVisible();
    await expect(session.submitButton()).not.toBeVisible();
    await expect(session.recoveryResumeButton()).toBeVisible();
    await expect(session.recoveryResumeButton()).toHaveText("Resume");
    await expect(session.recoveryFreshButton()).not.toBeVisible();

    await session.completedSessionNewAgentButton().click();
    await expect(session.newSessionDialog()).toBeVisible({ timeout: 5_000 });
    await session.newSessionPromptInput().fill("/e2e:simple-message");
    await session.newSessionStartButton().click();
    await expect(session.newSessionDialog()).not.toBeVisible({ timeout: 10_000 });

    await expect
      .poll(async () => (await apiClient.listTaskSessions(task.id)).sessions.length, {
        timeout: 30_000,
      })
      .toBe(2);
    await session.openSessionPicker();
    await expect(testPage.locator("[data-testid^='mobile-session-row-']")).toHaveCount(2, {
      timeout: 15_000,
    });
  });
});
