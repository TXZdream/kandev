import type { Page } from "@playwright/test";
import {
  kubernetesExecutorConfig,
  kubernetesProfileConfig,
  seedKubernetesBackend,
  test,
  expect,
  type KubernetesSeedData,
} from "../../fixtures/kubernetes-test-base";
import { type KubernetesCluster, type KubernetesPod } from "../../fixtures/kubernetes-tools";
import { ApiClient } from "../../helpers/api-client";
import {
  execInKubernetesPod,
  recreateForeignPod,
  waitForFailedSession,
  waitForKubernetesPod,
  waitForKubernetesPVC,
  waitForKubernetesResourceAbsent,
  waitForKubernetesRestart,
  waitForTaskResourceCleanupAttempt,
  waitForTaskSessionState,
} from "../../helpers/kubernetes";
import {
  waitForAgentMessage,
  waitForLatestSessionDone,
  waitForSessionDone,
} from "../../helpers/session";
import { SessionPage } from "../../pages/session-page";

function launchTask(
  apiClient: ApiClient,
  seed: KubernetesSeedData,
  title: string,
  description = "/e2e:simple-message",
) {
  return apiClient.createTaskWithAgent(seed.workspaceId, title, seed.agentProfileId, {
    description,
    workflow_id: seed.workflowId,
    workflow_step_id: seed.startStepId,
    executor_id: seed.executorId,
    executor_profile_id: seed.executorProfileId,
  });
}

async function assertUserVisibleFailure(page: Page, taskId: string, expected: RegExp) {
  await page.goto(`/t/${taskId}`);
  const session = new SessionPage(page);
  await session.waitForLoad(30_000);
  const chat = session.activeChat();
  const recoveryRows = chat.locator(
    "[data-testid='session-recovery-card']:has([data-testid='recovery-resume-button'], [data-testid='recovery-fresh-button'], [data-testid='recovery-restart-button'])",
  );
  await expect(recoveryRows).toHaveCount(1, { timeout: 30_000 });
  const recovery = recoveryRows.first();
  await expect(recovery).toBeVisible();
  const details = recovery.locator("details");
  await expect(details).toHaveCount(1);
  await details.locator("summary").click();
  await expect(details).toContainText(expected);
}

async function createProfile(
  apiClient: ApiClient,
  executorId: string,
  name: string,
  config: Record<string, string>,
) {
  return apiClient.createExecutorProfile(executorId, {
    name,
    config,
    prepare_script: "",
    cleanup_script: "",
    env_vars: [],
  });
}

const causalFailureCases: Array<{
  name: string;
  executorConfig?: (cluster: KubernetesCluster) => Record<string, string>;
  profileConfig: (cluster: KubernetesCluster) => Record<string, string>;
  expected: RegExp;
}> = [
  {
    name: "RBAC",
    executorConfig: (cluster) =>
      kubernetesExecutorConfig(cluster, {
        kubeconfig_path: cluster.restrictedKubeconfig,
        request_timeout_seconds: "10",
      }),
    profileConfig: (cluster) => kubernetesProfileConfig(cluster),
    expected: /forbidden|cannot create.*pods|RBAC/i,
  },
  {
    name: "scheduling",
    profileConfig: (cluster) =>
      kubernetesProfileConfig(cluster, {
        pod_template_yaml: cluster.podTemplate({
          nodeSelector: { "kandev.ai/e2e-never": "true" },
        }),
      }),
    expected: /schedul|didn't match|0\/1 nodes/i,
  },
  {
    name: "image pull",
    profileConfig: (cluster) =>
      kubernetesProfileConfig(cluster, {
        pod_template_yaml: cluster.podTemplate({
          image: "registry.invalid/kandev/e2e-missing:never",
          imagePullPolicy: "Always",
        }),
      }),
    expected: /ImagePullBackOff|ErrImagePull|image pull/i,
  },
  {
    name: "PVC",
    profileConfig: (cluster) =>
      kubernetesProfileConfig(cluster, {
        "workspace.mode": "existing_claim",
        "workspace.claim_name": "kandev-e2e-missing-claim",
      }),
    expected: /persistentvolumeclaim|PVC|not found/i,
  },
];

test("launches from a real in-cluster service account", async ({ cluster }) => {
  test.setTimeout(300_000);
  const backend = await cluster.startInClusterBackend();
  expect(
    (await fetch(`${backend.baseUrl}/ready`)).status,
    "the in-cluster fixture must provide an application-ready backend",
  ).toBe(200);
  const apiClient = new ApiClient(backend.baseUrl);
  const seed = await seedKubernetesBackend(apiClient, cluster, {
    label: "in-cluster",
    executorConfig: kubernetesExecutorConfig(cluster, {
      auth_mode: "in_cluster",
      kubeconfig_path: "",
      kube_context: "",
    }),
  });
  try {
    const result = await apiClient.testKubernetesConnection({
      config: kubernetesExecutorConfig(cluster, {
        auth_mode: "in_cluster",
        kubeconfig_path: "",
        kube_context: "",
      }),
      profile_config: kubernetesProfileConfig(cluster),
    });
    expect(
      result,
      `In-cluster connection result:\n${JSON.stringify(result, null, 2)}`,
    ).toMatchObject({
      success: true,
      namespace: cluster.namespace,
    });

    const task = await launchTask(apiClient, seed, "Kubernetes in-cluster launch");
    await waitForLatestSessionDone(apiClient, task.id, 1, "Waiting for in-cluster launch");
    expect(task.session_id).toBeTruthy();
    const pod = await waitForKubernetesPod(cluster, task.id, task.session_id!);
    expect(pod.metadata.labels?.["kandev.ai/executor-id"]).toBe(seed.executorId);
    const backendLogs = cluster.kubectl([
      "-n",
      cluster.controlNamespace,
      "exec",
      "pod/kandev-in-cluster",
      "-c",
      "backend",
      "--",
      "cat",
      "/data/home/logs/backend-logs.log",
    ]);
    expect(backendLogs).toContain("using verified remote helper cache");
    expect(backendLogs).toContain(cluster.remoteHelperCachePath);
  } finally {
    await apiClient.e2eReset(seed.workspaceId, [seed.workflowId]).catch(() => undefined);
    await apiClient.deleteExecutorProfile(seed.executorProfileId).catch(() => undefined);
    await apiClient.deleteExecutor(seed.executorId).catch(() => undefined);
    await cluster.cleanupWorkloads();
  }
});

test("reconnects to the same Pod after backend restart", async ({
  apiClient,
  seedData,
  cluster,
  backend,
}) => {
  test.setTimeout(300_000);
  const task = await launchTask(apiClient, seedData, "Kubernetes backend reconnect");
  expect(task.session_id).toBeTruthy();
  await waitForLatestSessionDone(apiClient, task.id, 1, "Launch before backend restart");
  const before = await waitForKubernetesPod(cluster, task.id, task.session_id!);
  const beforeMessages = (await apiClient.listSessionMessages(task.session_id!)).messages.length;

  await backend.restart();
  await expect
    .poll(
      async () =>
        (await apiClient.listKubernetesSessions(seedData.executorId)).find(
          (row) => row.task_id === task.id,
        )?.pod_name ?? "",
      { timeout: 90_000, message: "Waiting for Kubernetes reconnect inventory" },
    )
    .toBe(before.metadata.name);

  await apiClient.addUserMessage(task.id, task.session_id!, "/e2e:simple-message");
  await waitForSessionDone(apiClient, task.id, task.session_id!, "Turn after backend reconnect");
  await expect
    .poll(async () => (await apiClient.listSessionMessages(task.session_id!)).messages.length, {
      timeout: 60_000,
      message: "Waiting for post-reconnect agent response",
    })
    .toBeGreaterThan(beforeMessages);
  const after = await waitForKubernetesPod(cluster, task.id, task.session_id!);
  expect(after.metadata.uid).toBe(before.metadata.uid);
});

test("re-handshakes after a live main-container restart", async ({
  apiClient,
  seedData,
  cluster,
}) => {
  test.setTimeout(300_000);
  const task = await launchTask(apiClient, seedData, "Kubernetes container restart");
  expect(task.session_id).toBeTruthy();
  await waitForLatestSessionDone(apiClient, task.id, 1, "Launch before container restart");
  const before = await waitForKubernetesPod(cluster, task.id, task.session_id!);
  const restartCount =
    before.status?.containerStatuses?.find((row) => row.name === "kandev-agent")?.restartCount ?? 0;

  try {
    execInKubernetesPod(cluster, before.metadata.name, ["/bin/sh", "-c", "kill 1"]);
  } catch {
    // Expected: killing PID 1 closes the exec stream before kubectl receives an exit status.
  }
  const restarted = await waitForKubernetesRestart(cluster, before.metadata.name, restartCount);
  expect(restarted.metadata.uid).toBe(before.metadata.uid);

  await apiClient.addUserMessage(task.id, task.session_id!, "/e2e:simple-message");
  await waitForSessionDone(apiClient, task.id, task.session_id!, "Turn after agentctl restart");
  await expect
    .poll(
      async () =>
        (await apiClient.listKubernetesSessions(seedData.executorId)).find(
          (row) => row.task_id === task.id,
        )?.restarts ?? 0,
      { timeout: 60_000, message: "Waiting for restart count in Kubernetes settings status" },
    )
    .toBeGreaterThan(restartCount);
});

test("preserves a managed PVC across ordinary stop/resume and deletes it terminally", async ({
  apiClient,
  seedData,
  cluster,
}) => {
  test.setTimeout(300_000);
  const profile = await createProfile(
    apiClient,
    seedData.executorId,
    "E2E managed PVC",
    kubernetesProfileConfig(cluster, {
      "workspace.mode": "managed_pvc",
      "workspace.size": "1Gi",
      "workspace.access_modes": JSON.stringify(["ReadWriteOnce"]),
    }),
  );
  const managedSeed = { ...seedData, executorProfileId: profile.id };
  try {
    const task = await launchTask(
      apiClient,
      managedSeed,
      "Kubernetes managed PVC retention",
      'e2e:message("started")\ne2e:delay(60000)',
    );
    expect(task.session_id).toBeTruthy();
    const pod = await waitForKubernetesPod(cluster, task.id, task.session_id!);
    const claim = await waitForKubernetesPVC(cluster, task.id, task.session_id!);
    execInKubernetesPod(cluster, pod.metadata.name, [
      "/bin/sh",
      "-c",
      "printf retained > /workspace/kandev-retained",
    ]);
    await waitForAgentMessage(apiClient, task.session_id!, "started");
    expect(
      (await apiClient.listKubernetesSessions(seedData.executorId)).find(
        (row) => row.task_id === task.id,
      ),
    ).toMatchObject({
      session_id: task.session_id,
      retention_state: "active",
    });

    await apiClient.stopSession({ session_id: task.session_id! });
    await waitForTaskSessionState(apiClient, task.id, task.session_id!, "CANCELLED");
    await expect
      .poll(
        async () =>
          (await apiClient.listKubernetesSessions(seedData.executorId)).find(
            (row) => row.task_id === task.id,
          ),
        { timeout: 60_000, message: "Waiting for retained Kubernetes session status" },
      )
      .toMatchObject({ session_state: "CANCELLED", retention_state: "retained" });
    const resumed = await apiClient.launchSession(
      { task_id: task.id, intent: "resume", session_id: task.session_id! },
      90_000,
    );
    await expect
      .poll(
        async () =>
          (await apiClient.listKubernetesSessions(seedData.executorId)).find(
            (row) => row.task_id === task.id,
          ),
        { timeout: 90_000, message: "Waiting for active resumed Kubernetes session status" },
      )
      .toMatchObject({ session_state: "WAITING_FOR_INPUT", retention_state: "active" });
    expect(resumed.session_id).toBe(task.session_id);
    await waitForTaskSessionState(
      apiClient,
      task.id,
      task.session_id!,
      "WAITING_FOR_INPUT",
      90_000,
    );
    const beforeMessages = (await apiClient.listSessionMessages(task.session_id!)).messages.length;
    await apiClient.addUserMessage(task.id, task.session_id!, "/e2e:simple-message");
    await waitForSessionDone(apiClient, task.id, task.session_id!, "Managed PVC resume turn");
    await expect
      .poll(async () => (await apiClient.listSessionMessages(task.session_id!)).messages.length, {
        timeout: 60_000,
        message: "Waiting for the resumed managed-PVC session response",
      })
      .toBeGreaterThan(beforeMessages);
    const { sessions } = await apiClient.listTaskSessions(task.id);
    expect(sessions.map((session) => session.id)).toEqual([task.session_id]);
    const after = await waitForKubernetesPod(cluster, task.id, task.session_id!);
    const afterClaim = await waitForKubernetesPVC(cluster, task.id, task.session_id!);
    expect(after.metadata.uid).toBe(pod.metadata.uid);
    expect(afterClaim.metadata.uid).toBe(claim.metadata.uid);
    expect(
      execInKubernetesPod(cluster, after.metadata.name, ["cat", "/workspace/kandev-retained"]),
    ).toBe("retained");

    await apiClient.archiveTask(task.id);
    await waitForKubernetesResourceAbsent(cluster, "pod", pod.metadata.name);
    await waitForKubernetesResourceAbsent(cluster, "persistentvolumeclaim", claim.metadata.name);
  } finally {
    await apiClient.deleteExecutorProfile(profile.id).catch(() => undefined);
  }
});

test("retains an existing claim after terminal task cleanup", async ({
  apiClient,
  seedData,
  cluster,
}) => {
  test.setTimeout(300_000);
  const claimName = "kandev-e2e-existing";
  cluster.kubectl(["apply", "-f", "-"], {
    input: `apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: ${claimName}
  namespace: ${cluster.namespace}
spec:
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 1Gi
`,
  });
  const claimBefore = cluster.json<{ metadata: { uid: string } }>([
    "-n",
    cluster.namespace,
    "get",
    "persistentvolumeclaim",
    claimName,
  ]);
  const profile = await createProfile(
    apiClient,
    seedData.executorId,
    "E2E existing claim",
    kubernetesProfileConfig(cluster, {
      "workspace.mode": "existing_claim",
      "workspace.claim_name": claimName,
    }),
  );
  try {
    const task = await launchTask(
      apiClient,
      { ...seedData, executorProfileId: profile.id },
      "Kubernetes existing claim",
    );
    await waitForLatestSessionDone(apiClient, task.id, 1, "Existing-claim launch");
    expect(task.session_id).toBeTruthy();
    const pod = await waitForKubernetesPod(cluster, task.id, task.session_id!);
    cluster.kubectl([
      "-n",
      cluster.namespace,
      "wait",
      "--for=jsonpath={.status.phase}=Bound",
      `persistentvolumeclaim/${claimName}`,
      "--timeout=90s",
    ]);
    execInKubernetesPod(cluster, pod.metadata.name, [
      "/bin/sh",
      "-c",
      "printf existing-retained > /workspace/existing-retained",
    ]);
    await apiClient.deleteTask(task.id);
    await waitForKubernetesResourceAbsent(cluster, "pod", pod.metadata.name);
    const claimAfter = cluster.json<{ metadata: { uid: string } }>([
      "-n",
      cluster.namespace,
      "get",
      "persistentvolumeclaim",
      claimName,
    ]);
    expect(claimAfter.metadata.uid).toBe(claimBefore.metadata.uid);
  } finally {
    await apiClient.deleteExecutorProfile(profile.id).catch(() => undefined);
  }
});

test("refuses to delete a same-name foreign Pod with a different UID", async ({
  apiClient,
  seedData,
  cluster,
  backend,
}) => {
  test.setTimeout(240_000);
  const task = await launchTask(apiClient, seedData, "Kubernetes UID protection");
  await waitForLatestSessionDone(apiClient, task.id, 1, "UID-protection launch");
  expect(task.session_id).toBeTruthy();
  const original = await waitForKubernetesPod(cluster, task.id, task.session_id!);
  const foreign = recreateForeignPod(cluster, original);
  expect(foreign.metadata.uid).not.toBe(original.metadata.uid);

  await apiClient.archiveTask(task.id);
  const cleanup = await waitForTaskResourceCleanupAttempt(
    backend.tmpDir,
    task.id,
    /runtime stop operations failed/i,
  );
  expect(cleanup.attempts).toBeGreaterThan(0);
  const after = cluster.json<KubernetesPod>([
    "-n",
    cluster.namespace,
    "get",
    "pod",
    original.metadata.name,
  ]);
  expect(after.metadata.uid).toBe(foreign.metadata.uid);
});

test("refuses deletion when any kandev.ai ownership label is foreign", async ({
  apiClient,
  seedData,
  cluster,
  backend,
}) => {
  test.setTimeout(240_000);
  const task = await launchTask(apiClient, seedData, "Kubernetes label protection");
  await waitForLatestSessionDone(apiClient, task.id, 1, "Label-protection launch");
  expect(task.session_id).toBeTruthy();
  const pod = await waitForKubernetesPod(cluster, task.id, task.session_id!);
  cluster.kubectl([
    "-n",
    cluster.namespace,
    "label",
    "pod",
    pod.metadata.name,
    "kandev.ai/foreign-owner=true",
    "--overwrite",
  ]);

  await apiClient.archiveTask(task.id);
  const cleanup = await waitForTaskResourceCleanupAttempt(
    backend.tmpDir,
    task.id,
    /runtime stop operations failed/i,
  );
  expect(cleanup.attempts).toBeGreaterThan(0);
  const after = cluster.json<KubernetesPod>([
    "-n",
    cluster.namespace,
    "get",
    "pod",
    pod.metadata.name,
  ]);
  expect(after.metadata.uid).toBe(pod.metadata.uid);
  expect(after.metadata.labels?.["kandev.ai/foreign-owner"]).toBe("true");
});

for (const failure of causalFailureCases) {
  test(`surfaces causal ${failure.name} failure in user-visible status`, async ({
    apiClient,
    seedData,
    cluster,
    testPage,
  }) => {
    test.setTimeout(180_000);
    const executorConfig = failure.executorConfig?.(cluster);
    const executor = executorConfig
      ? await apiClient.createExecutor(`E2E Kubernetes ${failure.name}`, "k8s", executorConfig)
      : null;
    const executorId = executor?.id ?? seedData.executorId;
    const profile = await createProfile(
      apiClient,
      executorId,
      `E2E ${failure.name}`,
      failure.profileConfig(cluster),
    );
    try {
      const task = await launchTask(
        apiClient,
        { ...seedData, executorId, executorProfileId: profile.id },
        `Kubernetes ${failure.name} failure`,
      );
      await waitForFailedSession(apiClient, task.id, failure.expected, 120_000);
      await assertUserVisibleFailure(testPage, task.id, failure.expected);
      await apiClient.deleteTask(task.id).catch(() => undefined);
    } finally {
      await apiClient.deleteExecutorProfile(profile.id).catch(() => undefined);
      if (executor) await apiClient.deleteExecutor(executor.id).catch(() => undefined);
      await cluster.cleanupWorkloads();
    }
  });
}
