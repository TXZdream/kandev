import { test, expect } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";
import { waitForAgentMessage } from "../../helpers/session";
import { seedWorkspaceMove, transferBody } from "../../helpers/workspace-move";

test("Today confirms the exact cross-workspace transfer from a conversation", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const move = await seedWorkspaceMove(apiClient, seedData, "Planning");
  const task = await apiClient.createTask(seedData.workspaceId, "Transfer the proposal", {
    workflow_id: move.sourceWorkflow.id,
    workflow_step_id: move.sourceStep.id,
  });
  const args = await transferBody(
    apiClient,
    task.id,
    {
      workspaceId: move.destination.id,
      workflowId: move.destinationWorkflow.id,
      stepId: move.destinationStep.id,
    },
    "move-proposal",
  );
  const request = { task_id: task.id, ...args, preservation_policy: "preserve-task-identity-v1" };
  const session = await apiClient.startConfigChat(
    seedData.workspaceId,
    seedData.agentProfileId,
    [
      `e2e:mcp:kandev:transfer_task_kandev(${JSON.stringify(request)})`,
      'e2e:message("Transfer requested")',
    ].join("\n"),
  );
  await waitForAgentMessage(apiClient, session.session_id, "Transfer requested", 30_000);
  await testPage.goto(`/t/${session.task_id}`);
  const card = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card).toContainText("Move task to another workspace");
  await expect(card).toContainText("Transfer the proposal");
  await expect(card).toContainText(
    "Planning board / Work → Planning destination workspace / Planning delivery / Work",
  );
  await expect(card).toContainText("read the conversation");
  await assertNoDocumentHorizontalOverflow(testPage);
  await testPage.goto("/");
  const inbox = testPage
    .getByTestId("today-inbox")
    .getByTestId("confirmation-card")
    .filter({ hasText: "Transfer the proposal" });
  await expect(inbox).toBeVisible();
  expect((await apiClient.getTask(task.id)).workspace_id).toBe(seedData.workspaceId);
  await inbox.getByTestId("hold-confirm").click();
  await expect(inbox).toHaveCount(0);
  await expect
    .poll(() => apiClient.getTask(task.id))
    .toMatchObject({
      id: task.id,
      workspace_id: move.destination.id,
      workflow_id: move.destinationWorkflow.id,
      workflow_step_id: move.destinationStep.id,
    });
  await testPage.reload();
  await expect(testPage.getByTestId("today-inbox")).toBeVisible();
  await expect(inbox).toHaveCount(0);
});
