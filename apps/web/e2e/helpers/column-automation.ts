import { test, expect } from "../fixtures/test-base";
import type { AutomationRun } from "../../lib/types/automation";

export function columnScenarios() {
  for (const mode of ["manual", "on_entry"]) {
    test("column action " + mode, async ({ apiClient, seedData, testPage }) => {
      const { workspaceId, workflowId, startStepId, steps } = seedData;
      const other = steps.find((s) => s.id !== startStepId)!;
      await apiClient.updateWorkflowStep(startStepId, { events: { on_enter: [] } });
      const bind = async (step: string, label: string) => {
        const a = await apiClient.seedAutomation({
          workspaceId,
          workflowId,
          workflowStepId: step,
          taskMode: "normal_task",
          repositoryMode: "none",
          agentProfileId: seedData.agentProfileId,
          executorProfileId: seedData.worktreeExecutorProfileId,
          name: step === startStepId ? "Integrate" : "Deploy to production",
          prompt: 'e2e:message("column-output")',
        });
        const config = { mode, label, workflow_id: workflowId, step_id: step };
        await apiClient.wsRequest("automation.trigger.add", {
          automation_id: a.id,
          type: "workflow_step",
          enabled: true,
          config,
        });
        return a;
      };
      const a = await bind(startStepId, "Start checks");
      const deployment = mode === "manual" ? await bind(other.id, "Deploy") : null;
      const runs = async () =>
        (await apiClient.wsRequest<AutomationRun[]>("automation.runs.list", {
          automation_id: a.id,
        })) ?? [];
      const count = mode === "manual" ? 4 : 2;
      for (let i = 0; i < count; i++) {
        const task = await apiClient.createTask(workspaceId, "Candidate " + i, {
          workflow_id: workflowId,
          workflow_step_id: other.id,
        });
        await apiClient.moveTask(task.id, workflowId, startStepId);
      }
      const projected = await apiClient.wsRequest<Array<{ id: string; mode: string }>>(
        "automation.list",
        { workspace_id: workspaceId, columns: true },
      );
      expect(projected).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: a.id, mode })]),
      );
      if (mode === "on_entry") expect(await runs()).toHaveLength(count);
      if (mode === "manual") {
        expect(await runs()).toHaveLength(0);
        const previous = await apiClient.createTask(workspaceId, "Previous release", {
          workflow_id: workflowId,
          workflow_step_id: startStepId,
        });
        await apiClient.seedTaskSession(previous.id, { state: "WAITING_FOR_INPUT" });
        await apiClient.seedAutomationRun(a.id, "succeeded", previous.id);
      }
      await testPage.goto("/board");
      const row = testPage.getByTestId("column-action-" + a.id);
      await expect(row).toBeVisible({ timeout: 20000 });
      if (mode === "manual") {
        expect(await runs()).toHaveLength(1);
        await row.getByText("Start checks", { exact: true }).click();
        await testPage.getByRole("button", { name: "Cancel", exact: true }).click();
        expect(await runs()).toHaveLength(1);
        await row.getByText("Start checks", { exact: true }).click();
        await testPage.getByTestId("confirm-column-action").click();
      } else {
        await expect(row).toContainText("On entry");
      }
      await expect.poll(async () => (await runs()).length).toBe(mode === "manual" ? 2 : count);
      await testPage.reload();
      await expect(row).toBeVisible({ timeout: 20000 });
      if (mode === "manual") {
        await expect(row.getByRole("button")).toHaveCount(1);
        await expect(row.getByRole("button")).toHaveAccessibleName("Start checks");
        await expect(row).toHaveText("Start checks");
      }
      await expect
        .poll(async () => (await runs()).filter((r) => !!r.task_id).length === 2, {
          timeout: 30000,
        })
        .toBe(true);
      expect(await runs()).toHaveLength(mode === "manual" ? 2 : count);
      if (deployment) {
        const navigate = async (step: string) => {
          const navigator = testPage.getByTestId("mobile-board-navigator");
          if (!(await navigator.isVisible())) return;
          await navigator.tap();
          const drawer = testPage.getByTestId("mobile-board-navigator-drawer");
          await drawer.getByTestId("column-tab-" + steps.findIndex((s) => s.id === step)).tap();
          await expect(drawer).toBeHidden();
        };
        await navigate(other.id);
        const deploy = testPage.getByTestId("column-action-" + deployment.id);
        await expect(deploy.getByRole("button")).toHaveAccessibleName("Deploy");
        await deploy.getByRole("button").click();
        await expect(testPage.getByTestId("confirm-column-action")).toHaveText("Deploy");
        await testPage.getByRole("button", { name: "Cancel", exact: true }).click();
        await navigate(startStepId);
        const active = await apiClient.createTask(workspaceId, "Current release", {
          workflow_id: workflowId,
          workflow_step_id: startStepId,
        });
        await apiClient.wsRequest("automation.update", { id: a.id, max_concurrent_runs: 1 });
        await apiClient.seedTaskSession(active.id, { state: "RUNNING" });
        await apiClient.seedAutomationRun(a.id, "task_created", active.id);
        await testPage.reload();
        await row.getByRole("button").click();
        await testPage.getByRole("button", { name: "Cancel", exact: true }).click();
        expect(await runs()).toHaveLength(3);
        await row.getByRole("button").click();
        await testPage.getByTestId("confirm-column-action").click();
        await expect
          .poll(async () => new Set((await runs()).map((r) => r.task_id).filter(Boolean)).size, {
            timeout: 30000,
          })
          .toBe(4);
        const history = await runs();
        expect(history).toHaveLength(4);
        expect(history.some((r) => r.task_id === active.id && r.status === "task_created")).toBe(
          true,
        );
      }
    });
  }
}
