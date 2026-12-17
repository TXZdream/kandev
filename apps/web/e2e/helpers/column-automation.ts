import { test, expect } from "../fixtures/test-base";
import type { AutomationRun } from "../../lib/types/automation";

export function columnScenarios() {
  for (const mode of ["manual", "on_entry"]) {
    test("column action " + mode, async ({ apiClient, seedData, testPage }) => {
      const { workspaceId, workflowId, startStepId, steps } = seedData;
      const other = steps.find((s) => s.id !== startStepId)!;
      await apiClient.updateWorkflowStep(startStepId, { events: { on_enter: [] } });
      const a = await apiClient.seedAutomation({
        workspaceId,
        workflowId,
        workflowStepId: startStepId,
        taskMode: "normal_task",
        repositoryMode: "none",
        agentProfileId: seedData.agentProfileId,
        executorProfileId: seedData.worktreeExecutorProfileId,
        name: "Integrate",
        prompt: 'e2e:message("column-output")',
      });
      const config = { mode, label: "Start checks", workflow_id: workflowId, step_id: startStepId };
      await apiClient.wsRequest("automation.trigger.add", {
        automation_id: a.id,
        type: "workflow_step",
        enabled: true,
        config,
      });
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
      await testPage.goto("/board");
      const row = testPage.getByTestId("column-action-" + a.id);
      await expect(row).toBeVisible({ timeout: 20000 });
      if (mode === "manual") {
        expect(await runs()).toHaveLength(0);
        await row.getByText("Start checks", { exact: true }).click();
        await testPage.getByRole("button", { name: "Cancel", exact: true }).click();
        expect(await runs()).toHaveLength(0);
        await row.getByText("Start checks", { exact: true }).click();
        await testPage.getByTestId("confirm-column-action").click();
      } else {
        await expect(row).toContainText("On entry");
      }
      await expect.poll(async () => (await runs()).length).toBe(mode === "manual" ? 1 : count);
      await testPage.reload();
      await expect(row).toBeVisible({ timeout: 20000 });
      await expect
        .poll(async () => (await runs()).some((r) => !!r.task_id), { timeout: 30000 })
        .toBe(true);
      expect(await runs()).toHaveLength(mode === "manual" ? 1 : count);
    });
  }
}
