import { expect, test } from "../../fixtures/test-base";
import { entries, openConversation } from "./conversation-helpers";

function edit(resource_type: string, changes: Record<string, unknown>, resource_id?: string) {
  const target = { resource_type, resource_id };
  return `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify({ target, changes })})`;
}

for (const entry of entries) {
  test(`${entry} can undo workspace, task and private preference edits independently`, async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);
    const { workspaceId, workflowId, startStepId, agentProfileId } = seedData;
    const workspace = async () => {
      const item = (await apiClient.listWorkspaces()).workspaces.find((w) => w.id === workspaceId);
      if (!item) throw new Error("Missing workspace");
      return {
        description: item.description ?? "",
        default_agent_profile_id: item.default_agent_profile_id ?? "",
      };
    };
    const preferences = async () =>
      (await apiClient.getUserSettings()).settings.terminal_font_family ?? "";
    const [before, font, subject] = await Promise.all([
      workspace(),
      preferences(),
      apiClient.createTask(workspaceId, "Plan rollout", {
        workflow_id: workflowId,
        workflow_step_id: startStepId,
      }),
    ]);
    const title = async () =>
      (await apiClient.listTasks(workspaceId)).tasks.find((t) => t.id === subject.id)?.title;
    const changes = {
      description: "Delivery workspace",
      default_agent_profile_id:
        before.default_agent_profile_id === agentProfileId ? "" : agentProfileId,
    };
    const privateFont = "private-conversation-font";
    const prompt = [
      edit("workspace", changes, workspaceId),
      edit("task", { title: "Review rollout" }, subject.id),
      edit("user_settings", { terminal_font_family: privateFont }),
      'e2e:message("Settings request finished")',
    ].join("\n");
    const panel = await openConversation(entry, testPage, apiClient, seedData, prompt);
    const receipts = panel.getByTestId("change-receipt");
    await expect(receipts).toHaveCount(3, { timeout: 30_000 });
    await expect(panel.getByTestId("confirmation-card")).toHaveCount(0);
    const preferenceReceipt = receipts.filter({ hasText: "Updated personal preferences" });
    await expect(preferenceReceipt).not.toContainText(privateFont);
    const workspaceReceipt = receipts.filter({ hasText: "Updated workspace" });
    await expect(workspaceReceipt).toContainText(changes.description);
    const taskReceipt = receipts.filter({ hasText: "Updated Review rollout" });
    await expect(taskReceipt).toContainText("Plan rollout");
    const read = () => Promise.all([workspace(), title(), preferences()]);
    expect(await read()).toEqual([changes, "Review rollout", privateFont]);
    for (const [receipt, expected] of [
      [taskReceipt, [changes, subject.title, privateFont]],
      [workspaceReceipt, [before, subject.title, privateFont]],
      [preferenceReceipt, [before, subject.title, font]],
    ] as const) {
      await receipt.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(receipt).toHaveAttribute("data-status", "undone");
      expect(await read()).toEqual(expected);
    }
  });
}
