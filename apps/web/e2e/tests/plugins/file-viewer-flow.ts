import fs from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import type { ApiClient } from "../../helpers/api-client";
import { resetSeedRepositoryCheckout, type SeedData } from "../../fixtures/test-base";
import type { BackendContext } from "../../fixtures/backend";
import { installFixturePlugin } from "../../helpers/plugin-fixture";
import { GitHelper, makeGitEnv, createStandardProfile } from "../../helpers/git-helper";
import { SessionPage } from "../../pages/session-page";

export async function fileViewerFlow({
  testPage,
  apiClient,
  seedData,
  backend,
}: {
  testPage: Page;
  apiClient: ApiClient;
  seedData: SeedData;
  backend: BackendContext;
}) {
  await installFixturePlugin(testPage);
  const repo = path.join(backend.tmpDir, "repos", "e2e-repo");
  const git = new GitHelper(repo, makeGitEnv(backend.tmpDir));
  try {
    resetSeedRepositoryCheckout(seedData, backend.tmpDir);
    const model = Buffer.alloc(11 * 1024 * 1024, 1);
    fs.writeFileSync(path.join(repo, "workspace-model.stl"), model);
    git.stageAll();
    git.commit("add workspace model");
    const profile = await createStandardProfile(apiClient, "File viewer test");
    const task = await apiClient.createTaskWithAgent(
      seedData.workspaceId,
      "File preview approval",
      profile.id,
      {
        description: `e2e:mcp:kandev-rich-output:show_rich_output_kandev(${JSON.stringify({
          version: 2,
          catalog_version: 1,
          title: "Model preview",
          spec: {
            root: "model",
            elements: {
              model: { type: "FilePreview", props: { path: "workspace-model.stl" }, children: [] },
            },
          },
        })})`,
        workflow_id: seedData.workflowId,
        workflow_step_id: seedData.startStepId,
        repository_ids: [seedData.repositoryId],
      },
    );
    await testPage.goto(`/t/${task.id}`);
    const session = new SessionPage(testPage);
    await session.waitForLoad();
    await session.waitForChatIdle();
    const card = testPage.getByTestId("rich-output-file");
    await expect(card).toBeVisible();
    await expect(card.getByTestId("fixture-file-preview")).toHaveText(String(model.length));
    await card.getByTestId("rich-output-file-preview-toggle").click();
    await expect(card.getByTestId("plugin-file-preview")).toHaveCount(0);
    expect(await testPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    resetSeedRepositoryCheckout(seedData, backend.tmpDir);
  }
}
