import { test, expect } from "../../fixtures/test-base";
import { KanbanPage } from "../../pages/kanban-page";
import { SessionPage } from "../../pages/session-page";

const DONE_STATES = ["COMPLETED", "WAITING_FOR_INPUT"];

test.describe("Multi-session UX", () => {
  test("command panel navigation renders all existing session tabs", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(90_000);

    const title = "Command panel multi-session task";
    const task = await apiClient.createTask(seedData.workspaceId, title, {
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
    });
    const primary = await apiClient.seedTaskSession(task.id, {
      state: "WAITING_FOR_INPUT",
      sessionId: `command-panel-primary-${task.id}`,
      agentProfileId: seedData.agentProfileId,
      startedAt: "2026-08-26T00:00:00Z",
    });
    const secondary = await apiClient.seedTaskSession(task.id, {
      state: "WAITING_FOR_INPUT",
      sessionId: `command-panel-secondary-${task.id}`,
      agentProfileId: seedData.agentProfileId,
      startedAt: "2026-08-26T00:01:00Z",
    });

    const kanban = new KanbanPage(testPage);
    await kanban.goto();
    await expect(kanban.taskCardByTitle(title)).toBeVisible({ timeout: 10_000 });

    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await testPage.keyboard.press(`${modifier}+k`);
    const dialog = testPage.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 5_000 });
    await dialog.getByRole("combobox").fill(title);
    const option = dialog.getByRole("option").filter({ hasText: title });
    await expect(option).toBeVisible({ timeout: 10_000 });
    await option.click();

    await expect(testPage).toHaveURL(new RegExp(`/t/${task.id}$`));
    const session = new SessionPage(testPage);
    await expect(session.sessionTabBySessionId(primary.session_id)).toBeVisible({
      timeout: 10_000,
    });
    await expect(session.sessionTabBySessionId(secondary.session_id)).toBeVisible({
      timeout: 10_000,
    });
  });

  test("switching between tasks preserves correct session context", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);

    // Create two tasks with sessions
    const task1 = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Task Switch A",
      seedData.agentProfileId,
      {
        description: "/e2e:simple-message",
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
      },
    );
    const task2 = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Task Switch B",
      seedData.agentProfileId,
      {
        description: "/e2e:simple-message",
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
      },
    );

    // Wait for both to finish
    for (const task of [task1, task2]) {
      await expect
        .poll(
          async () => {
            const { sessions } = await apiClient.listTaskSessions(task.id);
            return DONE_STATES.includes(sessions[0]?.state ?? "");
          },
          { timeout: 30_000, message: `Waiting for ${task.id} to finish` },
        )
        .toBe(true);
    }

    // The Kanban snapshot can lag behind a just-completed session. Open the
    // known task directly; this test covers sidebar switching, not board refresh.
    await testPage.goto(`/t/${task1.id}`);
    await expect(testPage).toHaveURL(new RegExp(`/t/${task1.id}(?:[/?#]|$)`), {
      timeout: 15_000,
    });

    const session = new SessionPage(testPage);
    await session.waitForLoad();

    // After the AppSidebar overhaul, switching tasks via the sidebar restores
    // each task's dockview env layout. The restored layout can land the chat
    // panel as a non-active background tab in the right-column group, so the
    // chat-visible `waitForLoad()` gate (and a [data-testid=session-chat]:visible
    // lookup) isn't reliable right after a switch. Foreground the chat tab first,
    // then assert the session's mock response on the now-visible chat — this is
    // exactly what a user does to read the conversation after switching.
    await session.showSessionContext();
    await expect(
      session.activeChat().getByText("simple mock response", { exact: false }),
    ).toBeVisible({
      timeout: 15_000,
    });

    // Verify task 1 title is in the sidebar
    await expect(session.taskInSidebar("Task Switch A")).toBeVisible();
    await expect(session.taskInSidebar("Task Switch B")).toBeVisible();

    // Switch to task 2 via sidebar
    await session.clickTaskInSidebar("Task Switch B");

    // Wait for URL to change to task 2's session
    await expect(testPage).toHaveURL(new RegExp(`/t/${task2.id}(?:[/?#]|$)`), {
      timeout: 15_000,
    });

    // Verify chat loads for task 2
    await session.showSessionContext();
    await expect(
      session.activeChat().getByText("simple mock response", { exact: false }),
    ).toBeVisible({
      timeout: 15_000,
    });

    // Switch back to task 1
    await session.clickTaskInSidebar("Task Switch A");
    await expect(testPage).toHaveURL(new RegExp(`/t/${task1.id}(?:[/?#]|$)`), {
      timeout: 15_000,
    });
    await session.showSessionContext();
    await expect(
      session.activeChat().getByText("simple mock response", { exact: false }),
    ).toBeVisible({
      timeout: 15_000,
    });
  });
});
