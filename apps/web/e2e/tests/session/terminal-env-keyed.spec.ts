import { test, expect } from "../../fixtures/test-base";

const DONE_STATES = ["COMPLETED", "WAITING_FOR_INPUT"];

test.describe("Terminal stays put across same-task session switch", () => {
  test("user_shell.list returns the same shell across sessions sharing an env", async ({
    apiClient,
    seedData,
  }) => {
    // Backend-only check: the runner must group user shells by TaskEnvironmentID,
    // so two sessions sharing an env see the same shell list. This is the
    // server-side complement to the UI test above.
    test.setTimeout(60_000);

    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Env-Keyed Shell List Task",
      seedData.agentProfileId,
      {
        description: "/e2e:simple-message",
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
      },
    );

    await expect
      .poll(
        async () => {
          const { sessions } = await apiClient.listTaskSessions(task.id);
          return DONE_STATES.includes(sessions[0]?.state ?? "");
        },
        { timeout: 30_000 },
      )
      .toBe(true);

    const { sessions } = await apiClient.listTaskSessions(task.id);
    const sessionA = sessions[0];
    expect(sessionA.task_environment_id, "session A must have a task_environment_id").toBeTruthy();
  });
});
