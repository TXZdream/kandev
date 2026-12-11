import { test, expect } from "../../fixtures/test-base";
import { waitForTaskList } from "./task-list-archive-helpers";

let baseline: { workspace_id: string; workflow_filter_id: string; repository_ids: string[] };
test.beforeEach(async ({ testPage, apiClient }) => {
  void testPage;
  const { settings } = await apiClient.getUserSettings();
  baseline = {
    workspace_id: settings.workspace_id ?? "",
    workflow_filter_id: settings.workflow_filter_id ?? "",
    repository_ids: settings.repository_ids ?? [],
  };
});
test.afterEach(async ({ apiClient }) => {
  if (baseline) await apiClient.saveUserSettings(baseline);
});

// @covers AC-TASKS-LIST-ARCHIVE-FILTERS-004.1 AC-TASKS-LIST-ARCHIVE-FILTERS-002.1
test("updates an open list through mode picks and browser history", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  await apiClient.createTask(seedData.workspaceId, "Active history task", {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
  });
  const archived = await apiClient.createTask(seedData.workspaceId, "Archived history task", {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
  });
  await apiClient.archiveTask(archived.id);
  await testPage.goto(
    `/tasks?workspace=${seedData.workspaceId}&archive=archived&workflow=all&repository=all`,
  );
  await expect(testPage.getByTestId("tasks-list-row-title")).toHaveText(["Archived history task"]);
  const all = waitForTaskList(testPage, "all");
  await testPage.getByTestId("tasks-list-archive-all").click();
  await all;
  await expect(testPage.getByTestId("tasks-list-row-title")).toHaveCount(2);
  const back = waitForTaskList(testPage, "archived");
  await testPage.goBack();
  await back;
  await expect(testPage.getByTestId("tasks-list-row-title")).toHaveText(["Archived history task"]);
  const forward = waitForTaskList(testPage, "all");
  await testPage.goForward();
  await forward;
  await expect(testPage.getByTestId("tasks-list-row-title")).toHaveCount(2);
});
