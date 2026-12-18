import { test, expect } from "../fixtures/test-base";
import { WorkflowSettingsPage } from "../pages/workflow-settings-page";

export function columnPickerTest() {
  test("link existing automation with a visible blocked choice", async ({
    apiClient,
    seedData,
    testPage,
  }, info) => {
    const { workspaceId, workflowId, startStepId, steps } = seedData;
    const step = steps.find((s) => s.id === startStepId)!;
    const other = steps.find((s) => s.id !== startStepId)!;
    const seed = (workflowStepId: string, name: string) =>
      apiClient.seedAutomation({
        workspaceId,
        workflowId,
        workflowStepId,
        taskMode: "normal_task",
        repositoryMode: "none",
        agentProfileId: seedData.agentProfileId,
        executorProfileId: seedData.worktreeExecutorProfileId,
        name,
        prompt: "test",
      });
    const page = new WorkflowSettingsPage(testPage);
    const open = async () => {
      await page.goto(workspaceId);
      const card = await page.findWorkflowCard("E2E Workflow");
      await page.selectStep(card, step.name, info.project.name === "mobile-chrome");
      return card;
    };
    const card = await open();
    const opener = card.getByTestId("link-existing-automation");
    await expect(opener).toBeVisible();
    await seed(other.id, "Deploy elsewhere");
    await opener.click();
    const blocked = testPage.getByRole("radio", { name: /Deploy elsewhere/ });
    await expect(blocked).toBeDisabled();
    await expect(testPage.getByRole("dialog")).toContainText(other.name);
    await testPage.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();
    const a = await seed(step.id, "Release checks");
    await opener.click();
    await testPage.getByRole("radio", { name: /Release checks/ }).click();
    await testPage
      .getByTestId("column-settings-" + a.id)
      .getByRole("button", { name: "Link action" })
      .click();
    await expect(testPage.getByRole("dialog")).toHaveCount(0);
    await testPage.reload();
    const binding = (await open()).getByTestId("column-settings-" + a.id);
    await expect(binding).toBeVisible();
    await binding.getByRole("button", { name: "Unlink" }).click();
    await expect(binding).toHaveCount(0);
    const runs = await apiClient.wsRequest<unknown[]>("automation.runs.list", {
      automation_id: a.id,
    });
    expect(runs ?? []).toHaveLength(0);
  });
}
