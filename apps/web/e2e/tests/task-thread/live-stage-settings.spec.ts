import { test, expect } from "../../fixtures/test-base";
import { mockTurnGate } from "../../helpers/mock-turn-gate";
import { getMockAgent } from "../../helpers/agent-fixtures";
import { waitForAgentMessage, waitForSessionState } from "../../helpers/session";

for (const mode of ["idle", "stopped", "busy"]) {
  test(`stage model edits and Undo reach the ${mode} original agent`, async ({
    apiClient,
    testPage,
    seedData,
    backend,
  }) => {
    test.setTimeout(120_000);
    const stopped = mode === "stopped";
    const { workspaceId, workflowId, startStepId, agentProfileId, repositoryId } = seedData;
    const agent = getMockAgent((await apiClient.listAgents()).agents);
    const workflow = await apiClient.createWorkflow(workspaceId, "Model review");
    const step = await apiClient.createWorkflowStep(workflow.id, "Review model", 0, {
      is_start_step: true,
    });
    const task = await apiClient.createTaskWithAgent(workspaceId, "Subject", agentProfileId, {
      workflow_id: workflow.id,
      workflow_step_id: step.id,
      repository_ids: [repositoryId],
      description: "/e2e:simple-message",
    });
    const sessionId = task.session_id;
    if (!sessionId) throw new Error("Missing original session");
    const state = async (expectedState: string) =>
      waitForSessionState(apiClient, {
        taskId: task.id,
        sessionId,
        expectedState,
        message: "Waiting for the original agent",
        timeout: 30_000,
      });
    const selected = async () => {
      const { session } = await apiClient.getTaskSession(sessionId);
      return (session.metadata?.runtime_config_overrides as { model?: string } | undefined)?.model;
    };
    await state("WAITING_FOR_INPUT");
    await apiClient.setSessionModel(sessionId, "mock-slow");
    await expect.poll(selected).toBe("mock-slow");
    if (stopped) {
      expect((await apiClient.stopSession({ session_id: sessionId, force: true })).success).toBe(
        true,
      );
      await state("CANCELLED");
    }
    const args = {
      step_id: step.id,
      events: {
        on_enter: [
          {
            type: "configure_session",
            config: { rules: [{ agent_name: agent.name, operation: "set", model: "mock-smart" }] },
          },
        ],
      },
    };
    const editor = await apiClient.createTaskWithAgent(
      workspaceId,
      "Change model",
      agentProfileId,
      {
        workflow_id: workflowId,
        workflow_step_id: startStepId,
        repository_ids: [repositoryId],
        description: "/e2e:simple-message",
      },
    );
    const editorSession = editor.session_id!;
    await waitForSessionState(apiClient, {
      taskId: editor.id,
      sessionId: editorSession,
      expectedState: "WAITING_FOR_INPUT",
      message: "Waiting for the editing agent",
      timeout: 30_000,
    });
    await testPage.goto(`/t/${editor.id}`);
    await expect(testPage.getByTestId("task-thread")).toBeVisible();
    const turn = mode === "busy" ? mockTurnGate(backend.tmpDir, "Running turn finished") : null;
    if (turn) {
      await apiClient.addUserMessage(task.id, sessionId, turn.prompt);
      await state("RUNNING");
      const identity = await apiClient.getQueueSessionIdentity(task.id, sessionId);
      await apiClient.queueMessage(identity, "/e2e:utility-profile");
    }
    await apiClient.addUserMessage(
      editor.id,
      editorSession,
      [
        `e2e:mcp:kandev-configuration:update_workflow_step_kandev(${JSON.stringify(args)})`,
        'e2e:message("Model edit finished")',
      ].join("\n"),
    );
    await waitForAgentMessage(apiClient, editorSession, "Model edit finished", 30_000);
    const receipt = testPage.getByTestId("change-receipt").filter({ hasText: "Review model" });
    await expect(receipt).toHaveAttribute("data-status", "applied", { timeout: 15000 });
    if (turn) {
      await expect(receipt.getByRole("status")).toHaveText("Applying to running sessions");
      await state("RUNNING");
      await testPage.reload();
      await expect(receipt).toBeVisible({ timeout: 15_000 });
      await expect(receipt.getByRole("status")).toHaveText("Applying to running sessions");
      await turn.release();
    }
    await expect(receipt.getByRole("status")).toHaveText("Applied", { timeout: 15_000 });
    await expect.poll(selected).toBe("mock-smart");
    if (stopped) {
      await state("CANCELLED");
    } else {
      if (!turn) await apiClient.addUserMessage(task.id, sessionId, "/e2e:utility-profile");
      await waitForAgentMessage(apiClient, sessionId, "utility profile model: mock-smart", 20_000);
      await state("WAITING_FOR_INPUT");
    }
    await testPage.reload();
    await expect(receipt).toBeVisible({ timeout: 15_000 });
    await expect(receipt.getByRole("status")).toHaveText("Applied");
    await receipt.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(receipt).toHaveAttribute("data-status", "undone");
    await expect(receipt.getByRole("status")).toHaveCount(0);
    await expect.poll(selected).toBe("mock-slow");
    if (stopped) {
      await state("CANCELLED");
      const resumed = await apiClient.launchSession({ task_id: task.id, session_id: sessionId });
      expect(resumed.session_id).toBe(sessionId);
      await state("WAITING_FOR_INPUT");
    }
    await apiClient.addUserMessage(task.id, sessionId, "/e2e:utility-profile");
    await waitForAgentMessage(apiClient, sessionId, "utility profile model: mock-slow", 20_000);
  });
}
