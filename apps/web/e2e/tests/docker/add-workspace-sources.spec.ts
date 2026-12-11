import { expect, test } from "../../fixtures/docker-test-base";
import { E2E_IMAGE_TAG } from "../../fixtures/docker-probe";
import { startHTTPGitFixture } from "../../helpers/http-git-server";
import { waitForLatestSessionDone } from "../../helpers/session";
import { execFileSync } from "node:child_process";

function sourcePayload(remoteURL: string) {
  return {
    sources: [
      { kind: "repository", remote_url: remoteURL, provider: "gitlab", base_branch: "main" },
    ],
  };
}

function containerFile(containerID: string, file: string): string {
  return execFileSync("docker", ["exec", containerID, "cat", file], { encoding: "utf8" });
}

async function cleanupFixture(
  fixture: { close: () => Promise<void> },
  releaseBackendEnv?: () => Promise<void>,
): Promise<void> {
  let releaseError: unknown;
  try {
    await releaseBackendEnv?.();
  } catch (error) {
    releaseError = error;
  } finally {
    try {
      await fixture.close();
    } catch (closeError) {
      if (releaseError) {
        throw new AggregateError(
          [releaseError, closeError],
          "failed to release the backend environment and close the HTTP Git fixture",
        );
      }
      throw closeError;
    }
  }
  if (releaseError) throw releaseError;
}

test.describe("Docker executor — attach workspace sources", () => {
  test("rolls back a partially materialized remote batch", async ({
    apiClient,
    backend,
    seedData,
  }) => {
    test.setTimeout(180_000);
    const fixture = await startHTTPGitFixture(backend.tmpDir, "docker-rollback-source");
    let releaseBackendEnv: (() => Promise<void>) | undefined;
    try {
      releaseBackendEnv = await backend.useEnv(fixture.backendEnv);
      const { executors } = await apiClient.listExecutors();
      const dockerExecutor = executors.find((executor) => executor.type === "local_docker");
      expect(dockerExecutor).toBeTruthy();
      const fixtureProfile = await apiClient.createExecutorProfile(dockerExecutor!.id, {
        name: "E2E Docker rollback HTTP Git fixture",
        config: { image_tag: E2E_IMAGE_TAG },
        prepare_script: "",
        cleanup_script: "",
        env_vars: fixture.gitConfigEnvVars,
      });
      const task = await apiClient.createTaskWithAgent(
        seedData.workspaceId,
        "Docker source rollback",
        seedData.agentProfileId,
        {
          description: "/e2e:simple-message",
          workflow_id: seedData.workflowId,
          workflow_step_id: seedData.startStepId,
          repository_ids: [seedData.repositoryId],
          executor_profile_id: fixtureProfile.id,
        },
      );
      await waitForLatestSessionDone(apiClient, task.id, 1, "Waiting for Docker rollback task");
      const environment = await apiClient.getTaskEnvironment(task.id);
      expect(environment?.container_id).toBeTruthy();
      const failed = await apiClient.rawRequest(
        "POST",
        `/api/v1/tasks/${task.id}/workspace-sources`,
        {
          sources: [
            ...sourcePayload(fixture.remoteURL).sources,
            {
              kind: "repository",
              remote_url: fixture.remoteURL.replace(/\.git$/, "-missing.git"),
              provider: "gitlab",
              base_branch: "main",
            },
          ],
        },
      );
      expect(failed.status).toBe(422);
      expect((await apiClient.getTask(task.id)).repositories).toHaveLength(1);
      expect(() =>
        containerFile(
          environment!.container_id!,
          "/workspace/docker-rollback-source-main/remote-source.txt",
        ),
      ).toThrow();
    } finally {
      await cleanupFixture(fixture, releaseBackendEnv);
    }
  });
});
