import { test, expect } from "../../fixtures/test-base";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { seedNavigationBranch, seedNavigationTasks } from "./task-navigation-helpers";
import { GitHelper, makeGitEnv } from "../../helpers/git-helper";
import { KanbanPage } from "../../pages/kanban-page";
import { expandDisplaySettingsGroup } from "../../helpers/display-settings";

test.describe.configure({ retries: 0 });

// @covers AC-UI-TASK-NAVIGATION-RESPONSIVENESS-001.3 AC-UI-TASK-NAVIGATION-RESPONSIVENESS-001.4 AC-UI-TASK-NAVIGATION-RESPONSIVENESS-001.5
test.afterEach(async ({ backend }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  await testInfo.attach("task-navigation-backend.log", {
    path: backend.logPath,
    contentType: "text/plain",
  });
});

test("navigation branch setup leaves a dirty shared checkout untouched", async ({
  backend,
  seedData,
}) => {
  const sharedGit = new GitHelper(seedData.repositoryPath, makeGitEnv(backend.tmpDir));
  const sharedState = {
    branch: sharedGit.exec("git branch --show-current"),
    status: sharedGit.exec("git status --porcelain"),
  };
  const fixtureBackend = {
    ...backend,
    tmpDir: mkdtempSync(path.join(backend.tmpDir, "navigation-dirty-")),
  };
  const repositoryPath = path.join(fixtureBackend.tmpDir, "repos", "e2e-repo");
  mkdirSync(path.dirname(repositoryPath), { recursive: true });
  const fixtureRemote = path.join(fixtureBackend.tmpDir, "isolated-remote.git");
  execFileSync("git", ["clone", "--bare", seedData.repositoryRemoteURL, fixtureRemote], {
    env: makeGitEnv(fixtureBackend.tmpDir),
  });
  execFileSync("git", ["clone", fixtureRemote, repositoryPath], {
    env: makeGitEnv(fixtureBackend.tmpDir),
  });
  const git = new GitHelper(repositoryPath, makeGitEnv(fixtureBackend.tmpDir));
  const originalBranch = git.exec("git branch --show-current").trim();
  const dirtyBranch = `e2e-navigation-dirty-${randomUUID()}`;
  const mainFile = git.exec("git show origin/main:walkthrough_base.txt");
  git.exec(`git checkout -b ${dirtyBranch} origin/main`);
  const committedBranchFile = `${mainFile}committed navigation branch state\n`;
  git.modifyFile("walkthrough_base.txt", committedBranchFile);
  git.stageFile("walkthrough_base.txt");
  git.commit("seed divergent navigation checkout");
  const remoteNoise = "A-archive-noise-navigation.kt";
  git.createFile(remoteNoise, "noise from an earlier test\n");
  git.stageFile(remoteNoise);
  git.commit("seed unrelated remote main files");
  git.exec(`git push origin ${dirtyBranch}:main`);
  git.modifyFile(
    "walkthrough_base.txt",
    `${committedBranchFile}navigation fixture dirty-checkout sentinel\n`,
  );
  let seededBranch: string | undefined;
  try {
    seededBranch = seedNavigationBranch(fixtureBackend, seedData.repositoryBaselineOID);
    expect(git.exec(`git rev-parse ${seededBranch}^`).trim()).toBe(seedData.repositoryBaselineOID);
    expect(git.exec("git branch --show-current").trim()).toBe(dirtyBranch);
    expect(git.exec("git diff -- walkthrough_base.txt")).toContain(
      "navigation fixture dirty-checkout sentinel",
    );
    expect(git.exec(`git ls-remote --heads origin ${seededBranch}`)).toContain(seededBranch);
    expect(git.exec(`git ls-tree -r --name-only ${seededBranch}`)).not.toContain(remoteNoise);
    expect({
      branch: sharedGit.exec("git branch --show-current"),
      status: sharedGit.exec("git status --porcelain"),
    }).toEqual(sharedState);
  } finally {
    git.exec("git restore -- walkthrough_base.txt");
    git.exec(`git checkout ${originalBranch}`);
    git.exec(`git branch -D ${dirtyBranch}`);
    if (seededBranch) {
      git.exec(`git push origin --delete ${seededBranch}`);
      if (git.exec(`git branch --list ${seededBranch}`).trim())
        git.exec(`git branch -D ${seededBranch}`);
    }
    rmSync(fixtureBackend.tmpDir, { recursive: true, force: true });
  }
});

test("navigation task setup restores a dirty fixture checkout before launch", async ({
  apiClient,
  seedData,
  backend,
}) => {
  const git = new GitHelper(seedData.repositoryPath, makeGitEnv(backend.tmpDir));
  const original = git.exec("git show HEAD:walkthrough_base.txt");
  git.modifyFile("walkthrough_base.txt", `${original}dirty navigation task fixture\n`);
  try {
    const tasks = await seedNavigationTasks(apiClient, seedData, backend);
    expect(tasks).toHaveLength(2);
    expect(git.exec("git diff -- walkthrough_base.txt")).toBe("");
  } finally {
    git.exec("git restore -- walkthrough_base.txt");
  }
});

// The real-store hook test supplies RED for the missing projection; boot hydration
// avoids that race in this fixture. This browser case protects workflow filtering.
// @covers AC-UI-TASK-NAVIGATION-RESPONSIVENESS-001.1
test("overview keeps workflow filters scoped", async ({ testPage, apiClient, seedData }) => {
  const workflow = await apiClient.createWorkflow(
    seedData.workspaceId,
    "Second navigation workflow",
    "simple",
  );
  const steps = (await apiClient.listWorkflowSteps(workflow.id)).steps;
  const delayed = await apiClient.createTask(seedData.workspaceId, "Second navigation task", {
    workflow_id: workflow.id,
    workflow_step_id: steps[0].id,
  });
  const available = await apiClient.createTask(seedData.workspaceId, "Available navigation task", {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
  });
  await apiClient.saveUserSettings({ workspace_id: seedData.workspaceId, workflow_filter_id: "" });
  try {
    const kanban = new KanbanPage(testPage);
    await testPage.goto("/board?home=overview");
    await expect(kanban.taskCard(available.id)).toBeVisible();
    await expect(kanban.taskCard(delayed.id)).toBeVisible();
    await expect(testPage.getByTestId("display-button")).toBeEnabled();
    await testPage.getByTestId("display-button").click();
    await expandDisplaySettingsGroup(testPage, "filters");
    await testPage.getByTestId("display-workflow-filter").click();
    await testPage
      .getByRole("listbox")
      .getByRole("option", { name: workflow.name, exact: true })
      .click();
    await testPage.keyboard.press("Escape");
    await expect(kanban.taskCard(delayed.id)).toBeVisible();
    await expect(kanban.taskCard(available.id)).toHaveCount(0);
  } finally {
    await apiClient.saveUserSettings({
      workspace_id: seedData.workspaceId,
      workflow_filter_id: seedData.workflowId,
    });
    await apiClient.deleteWorkflow(workflow.id);
  }
});
