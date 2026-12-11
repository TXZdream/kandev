import { existsSync } from "node:fs";
import { test, expect } from "../../fixtures/test-base";

const DONE_STATES = ["COMPLETED", "WAITING_FOR_INPUT"];

/**
 * Tests for executor environment reuse across sessions.
 * Verifies that task environments persist across sessions and that
 * the API response includes container_id/sandbox_id fields.
 *
 * Note: E2E tests run with KANDEV_DOCKER_ENABLED=false and KANDEV_MOCK_AGENT=only,
 * so Docker container reuse cannot be tested end-to-end here.
 * Docker reconnect logic is covered by Go unit tests.
 */
test.describe("Executor reuse", () => {
  test("task environment API response includes executor_type field", async ({
    apiClient,
    seedData,
  }) => {
    // Create task with session, wait for completion
    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Env Fields Task",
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
        { timeout: 30_000, message: "Waiting for session to finish" },
      )
      .toBe(true);

    // Get environment and verify response shape
    const env = await apiClient.getTaskEnvironment(task.id);
    expect(env).not.toBeNull();
    expect(env!.task_id).toBe(task.id);
    expect(env!.status).toBe("ready");
    // executor_type should be present (standalone for mock agent)
    expect(env!.executor_type).toBeDefined();

    // Keep cleanup and verification in one attempt so a retry cannot recreate
    // the worker-scoped seed checkout and mask a cleanup regression.
    await apiClient.e2eReset(seedData.workspaceId, [seedData.workflowId]);
    expect(existsSync(seedData.repositoryPath)).toBe(true);
  });
});
