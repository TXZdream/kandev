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
  await testPage.goto("/today/changes");
  const row = testPage.getByTestId("change-history-row").filter({ hasText: args.name });
  await row.getByRole("link").click();
  await expect(testPage).toHaveURL(new RegExp(`/t/${task.id}.*sessionId=${task.session_id}`));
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

test("task edits show their previous values and guard later edits", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const options = { workflow_id: seedData.workflowId, workflow_step_id: seedData.startStepId };
  const subject = await apiClient.createTask(seedData.workspaceId, "Initial title", options);
  const edit = (title: string) =>
    `e2e:mcp:kandev:update_task_kandev(${JSON.stringify({ task_id: subject.id, title })})`;
  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    "Rename a related task",
    seedData.agentProfileId,
    {
      ...options,
      repository_ids: [seedData.repositoryId],
      description: [
        edit("Intermediate title"),
        edit("Final title"),
        'e2e:message("Edits finished")',
      ].join("\n"),
    },
  );
  await waitForAgentMessage(apiClient, task.session_id!, "Edits finished", 30_000);
  await testPage.goto(`/t/${task.id}`);
  const receipts = testPage.getByTestId("task-thread").getByTestId("change-receipt");
  const first = receipts.filter({ hasText: "Initial title" });
  const last = receipts
    .filter({ hasText: "Updated Final title" })
    .filter({ hasNotText: "Initial title" });
  const undo = { name: "Undo", exact: true };
  await first.getByRole("button", undo).click();
  await expect(first.getByRole("status")).toContainText("Final title");
  const title = async () =>
    (await apiClient.listTasks(seedData.workspaceId)).tasks.find((t) => t.id === subject.id)?.title;
  expect(await title()).toBe("Final title");
  await last.getByRole("button", undo).click();
  await expect(last).toHaveAttribute("data-status", "undone");
  expect(await title()).toBe("Intermediate title");
  await testPage.reload();
  await first.getByRole("button", undo).click();
  await expect(receipts.filter({ hasText: "Intermediate title" }).first()).toHaveAttribute(
    "data-status",
    "undone",
  );
  expect(await title()).toBe("Initial title");
});
