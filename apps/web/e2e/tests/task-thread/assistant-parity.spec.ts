import { test, expect } from "../../fixtures/test-base";
import { waitForAgentMessage } from "../../helpers/session";

test("a task agent edits a workflow and the thread restores its Undo after reload", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const workflow = await apiClient.createWorkflow(seedData.workspaceId, "Thread receipt");
  const args = { workflow_id: workflow.id, name: "Verify on device", position: 0 };
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    "Add a verification stage",
    seedData.agentProfileId,
    {
      description: [
        `e2e:mcp:kandev-configuration:create_workflow_step_kandev(${JSON.stringify(args)})`,
        'e2e:message("Stage request finished")',
      ].join("\n"),
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [seedData.repositoryId],
    },
  );
  await waitForAgentMessage(apiClient, task.session_id!, "Stage request finished", 30_000);
  const steps = async () =>
    (await apiClient.listWorkflowSteps(workflow.id)).steps.map((step) => step.name);
  expect(await steps()).toContain(args.name);
  await testPage.goto(`/t/${task.id}`);
  const receipt = testPage
    .getByTestId("task-thread")
    .getByTestId("change-receipt")
    .filter({ hasText: args.name });
  await expect(receipt).toHaveAttribute("data-status", "applied");
  await testPage.reload();
  await receipt.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(receipt).toHaveAttribute("data-status", "undone");
  expect(await steps()).not.toContain(args.name);
  await testPage.reload();
  await expect(receipt).toHaveAttribute("data-status", "undone");
});
