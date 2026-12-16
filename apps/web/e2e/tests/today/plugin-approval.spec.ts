import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "../../fixtures/test-base";
import {
  configureFixturePlugin,
  PLUGIN_ID,
  uninstallFixturePlugin,
} from "../../helpers/plugin-fixture";
import { entries, openConversation } from "./conversation-helpers";

test.afterEach(async ({ apiClient }) => {
  await uninstallFixturePlugin(apiClient);
});

for (const entry of entries) {
  test(`${entry} reads plugin data immediately and waits for report approval`, async ({
    testPage,
    apiClient,
    seedData,
    backend,
  }) => {
    test.setTimeout(120_000);
    await configureFixturePlugin(testPage);
    const data = join(backend.tmpDir, ".kandev", "plugins", PLUGIN_ID, "data");
    const records = (kind: string) => {
      const file = join(data, `automation-${kind}.jsonl`);
      if (!existsSync(file)) return [];
      return readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    };
    const report = `Private report from ${entry}`;
    const prompt = [
      "e2e:mcp:kandev:kandev_kandev_plugin_e2e_list_findings({})",
      `e2e:mcp:kandev:kandev_kandev_plugin_e2e_complete_report(${JSON.stringify({ report })})`,
      'e2e:message("Plugin request finished")',
    ].join("\n");
    const panel = await openConversation(entry, testPage, apiClient, seedData, prompt);
    const card = panel.getByTestId("confirmation-card").filter({ hasText: "complete_report" });
    await expect(card).toHaveAttribute("data-status", "held", { timeout: 30_000 });
    await expect(card).not.toContainText(report);
    const listed = await apiClient.rawRequest(
      "GET",
      `/api/v1/workspaces/${seedData.workspaceId}/holds?status=held`,
    );
    expect(listed.ok).toBe(true);
    const { holds } = await listed.json();
    expect(holds).toHaveLength(1);
    expect(JSON.stringify(holds)).not.toContain(report);
    const binding = {
      workspace_id: seedData.workspaceId,
      task_id: holds[0].task_id,
      session_id: holds[0].session_id,
      surface: "kanban-task",
    };
    expect(records("findings")).toEqual([binding]);
    expect(records("reports")).toEqual([]);
    await card.getByTestId("hold-confirm").click();
    await expect(card).toHaveCount(0);
    await expect(panel.getByTestId("conversation-holds")).toHaveCount(0);
    await expect.poll(() => records("reports")).toEqual([{ ...binding, report }]);
  });
}
