import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import type { SeedData } from "../../fixtures/test-base";
import { resetSeedRepositoryCheckout } from "../../helpers/seed-repository-checkout";
import type { BackendContext } from "../../fixtures/backend";
import type { ApiClient } from "../../helpers/api-client";
import { GitHelper, makeGitEnv, createStandardProfile } from "../../helpers/git-helper";
import { SessionPage } from "../../pages/session-page";
import { waitForSessionDone } from "../../helpers/session";

export const AVAILABLE = "navigation-available";
export const HELD = "navigation-held";
export const ROOT_FILE = "navigation-root.ts";

type NavigationTaskOptions = {
  executorProfileId?: string;
  withRepository?: boolean;
};

export function seedNavigationBranch(backend: BackendContext, baselineOID: string) {
  const git = new GitHelper(
    path.join(backend.tmpDir, "repos", "e2e-repo"),
    makeGitEnv(backend.tmpDir),
  );
  const branch = `e2e-navigation-${randomUUID()}`;
  const worktreePath = path.join(backend.tmpDir, branch);
  git.exec(`git worktree add -b ${branch} "${worktreePath}" ${baselineOID}`);
  const branchGit = new GitHelper(worktreePath, makeGitEnv(backend.tmpDir));
  try {
    for (const file of [ROOT_FILE, `${AVAILABLE}/available.ts`, `${HELD}/held.ts`])
      branchGit.createFile(file, "export const navigationFixture = true;\n");
    branchGit.stageAll();
    if (branchGit.exec("git status --short").trim())
      branchGit.commit("seed navigation responsiveness");
    branchGit.exec(`git push origin ${branch}`);
  } finally {
    git.exec(`git worktree remove --force "${worktreePath}"`);
  }
  return branch;
}

export async function seedNavigationTasks(
  api: ApiClient,
  seed: SeedData,
  backend: BackendContext,
  { executorProfileId, withRepository = true }: NavigationTaskOptions = {},
) {
  if (withRepository) resetSeedRepositoryCheckout(seed, backend.tmpDir);
  const branch = withRepository
    ? seedNavigationBranch(backend, seed.repositoryBaselineOID)
    : undefined;
  const profile = await createStandardProfile(api, "navigation-responsiveness");
  const tasks = [];
  for (const suffix of ["A", "B"]) {
    const task = await api.createTaskWithAgent(
      seed.workspaceId,
      `Navigation ${suffix}`,
      profile.id,
      {
        description: "/e2e:simple-message",
        workflow_id: seed.workflowId,
        workflow_step_id: seed.startStepId,
        ...(branch
          ? { repositories: [{ repository_id: seed.repositoryId, base_branch: branch }] }
          : {}),
        executor_profile_id: executorProfileId ?? seed.worktreeExecutorProfileId,
      },
    );
    tasks.push(task);
    // Local executor sessions share the checkout's Git index, so finish each
    // branch checkout before launching the next session.
    await waitForSessionDone(
      api,
      task.id,
      task.session_id!,
      "Navigation fixture turn settled",
      30_000,
    );
  }
  return tasks;
}

export async function exposeNavigationStore(page: Page) {
  await page.addInitScript(() => {
    (window as Window & { __KANDEV_E2E_EXPOSE_STORE__?: boolean }).__KANDEV_E2E_EXPOSE_STORE__ =
      true;
  });
}

export async function selectNavigationTask(page: Page, title: string, mobile = false) {
  if (mobile) {
    await page.getByTestId("mobile-task-picker-trigger").tap();
    const sheet = page.getByRole("dialog", { name: "Tasks", exact: true });
    await sheet
      .getByTestId("sidebar-task-item")
      .filter({ has: page.getByText(title, { exact: true }) })
      .tap();
    await expect(sheet).not.toBeVisible();
  } else await new SessionPage(page).sidebarTaskItem(title).click();
}
