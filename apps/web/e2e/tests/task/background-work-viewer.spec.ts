import { expect, test } from "../../fixtures/test-base";
import { watchWs, type WsWatcher } from "../../helpers/causal-waits";
import { assertVerticalCentersAligned } from "../../helpers/layout-assertions";
import { firstSessionId } from "../../helpers/session";
import { SessionPage } from "../../pages/session-page";
import { expectLiveJobSurvivesSnapshot } from "./background-work-snapshot.helpers";

test("a live background job survives an older empty snapshot", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  await expectLiveJobSurvivesSnapshot(testPage, apiClient, seedData);
});

const RUNNING_ID = "bg-running";
const WAITING_ID = "bg-waiting";
const UNKNOWN_ID = "bg-unknown";
const COMPLETED_ID = "bg-completed";
const LONG_COMMAND =
  "npm run build --watch --filter=@kandev/a-very-long-unbroken-package-name-with-no-separators";

async function seedWorkloads(
  apiClient: import("../../helpers/api-client").ApiClient,
  sessionId: string,
  rows: Array<{
    work_id: string;
    title?: string;
    kind?: string;
    state: string;
    exit_code?: number;
    output?: string;
  }>,
  ws?: WsWatcher,
) {
  for (const row of rows) {
    const update = ws?.waitForEvent("session.background_work.updated");
    await apiClient.recordBackgroundWorkload(sessionId, {
      work_id: row.work_id,
      run_id: row.work_id,
      kind: row.kind ?? "shell",
      title: row.title ?? row.work_id,
      state: row.state,
      exit_code: row.exit_code,
      output: row.output,
      revision: 10,
    });
    await update;
  }
}

test.describe("Background work viewer", () => {
  test("running-only summary and Active/History separation", async ({
    apiClient,
    seedData,
    testPage,
    prCapture,
  }) => {
    test.setTimeout(120_000);
    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Background work viewer",
      seedData.agentProfileId,
      {
        description: "background work viewer",
        repository_ids: [seedData.repositoryId],
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
      },
    );
    const ws = watchWs(testPage);
    await testPage.goto(`/t/${task.id}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();
    const sessionId = await firstSessionId(apiClient, task.id);

    await seedWorkloads(
      apiClient,
      sessionId,
      [
        { work_id: RUNNING_ID, title: "", state: "running" },
        {
          work_id: WAITING_ID,
          title: "Waiting subagent",
          kind: "subagent",
          state: "waiting",
          output: "Inspection is ready",
        },
        { work_id: UNKNOWN_ID, title: "Unknown poller", state: "unknown" },
        { work_id: COMPLETED_ID, title: "Finished job", state: "completed", exit_code: 0 },
      ],
      ws,
    );

    const chip = testPage.getByTestId("background-work-chip");
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("1 Background Job");

    await chip.click();
    const summary = testPage.getByTestId("background-work-summary-list");
    await expect(summary).toBeVisible();
    await expect(summary.getByTestId(`background-work-summary-item-${RUNNING_ID}`)).toBeVisible();
    await expect(summary.getByTestId(`background-work-summary-item-${WAITING_ID}`)).toHaveCount(0);
    await expect(summary.getByTestId(`background-work-summary-item-${UNKNOWN_ID}`)).toHaveCount(0);
    await expect(summary).not.toContainText("waiting");
    await expect(summary).not.toContainText("unknown");

    await summary.getByTestId("background-work-view-all-button").click();
    const overview = testPage.getByTestId("background-work-mobile-overview");
    await expect(overview).toBeVisible();
    await expect(overview.getByText("Background Work", { exact: true })).toHaveCount(1);
    await expect(testPage.getByTestId("background-work-tab-active")).toContainText("Active (2)");
    await expect(testPage.getByTestId("background-work-tab-history")).toContainText("History (2)");
    const running = overview.getByTestId(`background-workload-card-${RUNNING_ID}`);
    const badge = running.getByTestId(`background-work-state-${RUNNING_ID}`);
    await expect(badge).toHaveText("Running");
    await expect(running.getByText("Output unavailable", { exact: true })).toBeVisible();
    await expect(running.getByRole("button")).toHaveAccessibleName(
      /Shell.*Running.*Output unavailable/,
    );
    await assertVerticalCentersAligned(
      running.getByText("Shell", { exact: true }),
      badge,
      "Shell and status",
    );
    const waiting = overview.getByTestId(`background-workload-card-${WAITING_ID}`);
    await expect(waiting).toBeVisible();
    await expect(waiting.getByText(/^(No output|Output unavailable)$/)).toHaveCount(0);
    await expect(testPage.getByTestId(`background-workload-card-${UNKNOWN_ID}`)).toHaveCount(0);
    await prCapture.screenshot("background-work-desktop-overview", {
      caption:
        "Desktop Background Work tab with clickable job rows and an output availability notice",
    });

    await testPage.getByTestId("background-work-tab-history").click();
    await expect(testPage.getByTestId(`background-workload-card-${UNKNOWN_ID}`)).toBeVisible();
    await expect(testPage.getByTestId(`background-work-state-${UNKNOWN_ID}`)).toHaveText("Unknown");
    await expect(testPage.getByTestId(`background-work-state-${COMPLETED_ID}`)).toHaveText(
      "Completed",
    );

    // Counts stay independent from the query, and an empty search keeps the
    // selected History tab instead of resetting to Active.
    await testPage.getByTestId("background-work-search").fill("missing");
    await expect(testPage.getByTestId("background-work-empty")).toHaveText(
      "No matching background work.",
    );
    await expect(testPage.getByTestId("background-work-tab-history")).toContainText("History (2)");
    await testPage.getByTestId("background-work-search").fill("");

    // A live transition never closes the open overview or changes its tab.
    await apiClient.recordBackgroundWorkload(sessionId, {
      work_id: RUNNING_ID,
      run_id: RUNNING_ID,
      kind: "shell",
      title: "",
      state: "completed",
      exit_code: 0,
      revision: 11,
    });
    await expect(testPage.getByTestId("background-work-tab-active")).toContainText("Active (1)");
    await expect(testPage.getByTestId("background-work-tab-history")).toContainText("History (3)");
    await expect(testPage.getByTestId("background-work-tab-history")).toHaveAttribute(
      "data-state",
      "active",
    );
    await expect(chip).toHaveCount(0);
  });

  test("narrow fine-pointer viewport keeps touch-sized running inspection", async ({
    apiClient,
    seedData,
    testPage,
  }) => {
    test.setTimeout(120_000);
    await testPage.setViewportSize({ width: 320, height: 720 });
    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "Narrow fine-pointer background work",
      seedData.agentProfileId,
      {
        description: "narrow fine-pointer background work",
        repository_ids: [seedData.repositoryId],
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
      },
    );
    const ws = watchWs(testPage);
    await testPage.goto(`/t/${task.id}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();
    const sessionId = await firstSessionId(apiClient, task.id);

    await seedWorkloads(
      apiClient,
      sessionId,
      [{ work_id: RUNNING_ID, title: LONG_COMMAND, state: "running" }],
      ws,
    );

    const chip = testPage.getByTestId("background-work-chip");
    await expect(chip).toBeVisible();
    const chipBox = await chip.boundingBox();
    expect(chipBox).not.toBeNull();
    expect(chipBox!.height).toBeGreaterThanOrEqual(44);
    expect(chipBox!.width).toBeGreaterThanOrEqual(44);

    await chip.click();
    const summary = testPage.getByTestId("background-work-summary-list");
    await expect(summary).toBeVisible();
    const open = summary.getByTestId(`background-work-open-button-${RUNNING_ID}`);
    const openBox = await open.boundingBox();
    expect(openBox).not.toBeNull();
    expect(openBox!.height).toBeGreaterThanOrEqual(44);
    expect(openBox!.width).toBeGreaterThanOrEqual(44);

    const overflow = await testPage.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
