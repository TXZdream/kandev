import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { expect, type Page, type TestInfo } from "@playwright/test";
import type { ApiClient } from "./api-client";
import type { PrAssetCapture } from "./pr-asset-capture";
import type { SeedData } from "../fixtures/test-base";
import type { BackendContext } from "../fixtures/backend";
import { SessionPage } from "../pages/session-page";
import { attachGatewayTrafficCapture } from "./ws-traffic";

type RecoveryBrowserContext = {
  page: Page;
  apiClient: ApiClient;
  seedData: SeedData;
  backend: BackendContext;
  testInfo: TestInfo;
  mobile: boolean;
  prCapture?: PrAssetCapture;
};

const execute = promisify(execFile);

type FixtureAction =
  | "seed"
  | "seed_pruned"
  | "assert_pruned_restored"
  | "seed_ambiguous"
  | "seed_unblocked"
  | "assert_reconstructed"
  | "assert_ambiguous_unrepaired";

export async function deliveryRecordRecoveryFixture(
  fixtureRoot: string,
  sessionId: string,
  action: FixtureAction,
) {
  expect(path.basename(fixtureRoot)).toMatch(/^kandev-e2e-/);
  const result = await execute(
    path.resolve(
      process.cwd(),
      `../backend/bin/e2e-delivery-fixture${process.platform === "win32" ? ".exe" : ""}`,
    ),
    ["-test.run=^TestDeliveryRecordRecoveryFixture$", "-test.timeout=2m", "-test.v"],
    {
      cwd: path.resolve(process.cwd(), "../backend"),
      env: {
        ...process.env,
        KANDEV_E2E_RECORD_ROOT: fixtureRoot,
        KANDEV_E2E_RECORD_SESSION: sessionId,
        KANDEV_E2E_RECORD_ACTION: action,
      },
      timeout: 150_000,
      maxBuffer: 1 << 20,
    },
  ).catch((failure: unknown) => {
    const output = failure as { stdout?: string; stderr?: string };
    throw new Error(
      `Delivery record fixture failed:\n${output.stdout ?? ""}\n${output.stderr ?? ""}`,
    );
  });
  const marker = {
    seed: "KANDEV_E2E_RECORD_FIXTURE:seeded",
    seed_pruned: "KANDEV_E2E_RECORD_FIXTURE:seeded",
    assert_pruned_restored: "KANDEV_E2E_RECORD_FIXTURE:pruned_restored",
    seed_ambiguous: "KANDEV_E2E_RECORD_FIXTURE:seeded",
    seed_unblocked: "KANDEV_E2E_RECORD_FIXTURE:seeded",
    assert_reconstructed: "KANDEV_E2E_RECORD_FIXTURE:reconstructed_once",
    assert_ambiguous_unrepaired: "KANDEV_E2E_RECORD_FIXTURE:ambiguous_unrepaired",
  }[action];
  expect(result.stdout).toContain(marker);
}

export async function createDeliveryRecordRecoverySession(
  apiClient: ApiClient,
  seedData: SeedData,
  fixtureRoot: string,
  title: string,
  options: { ambiguous?: boolean; unblocked?: boolean; pruned?: boolean } = {},
) {
  const { ambiguous = false, unblocked = false } = options;
  const { agents } = await apiClient.listAgents();
  const owner = agents.find((agent) =>
    agent.profiles?.some((profile) => profile.id === seedData.agentProfileId),
  );
  if (!owner) throw new Error("seed mock-agent profile owner is missing");

  const taskId = `delivery-record-${randomUUID()}`;
  const sessionId = `${taskId}-session`;
  const tracePath = path.join(fixtureRoot, `${taskId}-acp-trace.jsonl`);
  fs.writeFileSync(tracePath, "");
  const profile = await apiClient.createAgentProfile(owner.id, taskId, {
    model: "mock-fast",
    env_vars: [{ key: "E2E_MOCK_AGENT_ACP_TRACE_FILE", value: tracePath }],
  });
  const task = await apiClient.createTask(seedData.workspaceId, title, {
    workflow_id: seedData.workflowId,
    workflow_step_id: seedData.startStepId,
    agent_profile_id: profile.id,
    repository_ids: [seedData.repositoryId],
  });
  const seeded = unblocked
    ? await apiClient.launchSession({
        task_id: task.id,
        agent_profile_id: profile.id,
        executor_profile_id: seedData.worktreeExecutorProfileId,
        intent: "start",
        launch_workspace: true,
      })
    : await apiClient.seedTaskSession(task.id, {
        state: "WAITING_FOR_INPUT",
        sessionId,
        agentProfileId: profile.id,
        repositoryId: seedData.repositoryId,
      });
  if (unblocked) {
    await expect
      .poll(async () => (await apiClient.getTaskEnvironment(task.id))?.status, {
        timeout: 60_000,
      })
      .toBe("ready");
    await expect
      .poll(async () => (await apiClient.getTaskSession(seeded.session_id)).session.state, {
        timeout: 30_000,
      })
      .toBe("WAITING_FOR_INPUT");
    await apiClient.stopSession({ session_id: seeded.session_id, force: true });
  }
  let action: FixtureAction = "seed";
  if (ambiguous) action = "seed_ambiguous";
  else if (unblocked) action = "seed_unblocked";
  if (options.pruned) action = "seed_pruned";
  await deliveryRecordRecoveryFixture(fixtureRoot, seeded.session_id, action);
  const promptMessage = ambiguous
    ? "Ambiguous saved instruction 1"
    : "Inspect the saved work and continue from the same conversation";
  await expect
    .poll(async () => {
      const { messages } = await apiClient.listSessionMessages(seeded.session_id);
      return messages.some((message) => message.content === promptMessage);
    })
    .toBe(true);
  return { task, sessionId: seeded.session_id, tracePath, promptMessage };
}

function mockPrompts(tracePath: string): string[] {
  const contents = fs.readFileSync(tracePath, "utf8");
  return contents.split("\n").flatMap((line) => {
    if (!line.trim()) return [];
    try {
      const record = JSON.parse(line) as { event?: string; prompt?: string };
      return record.event === "prompt" ? [record.prompt ?? ""] : [];
    } catch {
      return [];
    }
  });
}

export function mockPromptCount(tracePath: string): number {
  return mockPrompts(tracePath).length;
}

const RESTORED_NOTICE =
  "The session was interrupted. Your conversation is restored. You can continue.";

async function recoverySession(apiClient: ApiClient, taskId: string, sessionId: string) {
  const { session } = await apiClient.getTaskSession(sessionId);
  if (session.id !== sessionId || session.task_id !== taskId) {
    throw new Error(`task ${taskId} no longer has session ${sessionId}`);
  }
  return session;
}

export async function recoverySnapshot(apiClient: ApiClient, taskId: string, sessionId: string) {
  const session = await recoverySession(apiClient, taskId, sessionId);
  const recovery = session?.metadata?.agent_delivery_recovery as { revision?: number } | undefined;
  const { messages } = await apiClient.listSessionMessages(sessionId);
  return {
    revision: recovery?.revision,
    messageCount: messages.filter((message) => message.author_type === "user").length,
  };
}

export async function exerciseLiveDeliveryRecordBlock({
  page,
  apiClient,
  seedData,
  backend,
  testInfo,
}: RecoveryBrowserContext) {
  testInfo.setTimeout(180_000);
  const broken = await createDeliveryRecordRecoverySession(
    apiClient,
    seedData,
    backend.tmpDir,
    "Live delivery recovery",
    { unblocked: true },
  );
  const initial = await recoverySession(apiClient, broken.task.id, broken.sessionId);
  expect(initial.metadata?.last_agent_error ?? null).toBeNull();
  expect(initial.metadata?.agent_delivery_recovery ?? null).toBeNull();
  expect(initial?.session_recovery_blocks ?? []).toEqual([]);
  const traffic = attachGatewayTrafficCapture(page);
  await page.goto(`/t/${broken.task.id}`);
  const session = new SessionPage(page);
  await session.waitForLoad();
  const probe = "Inspect the saved work before continuing";
  const firstProbeFrame = traffic.frames.length;
  await apiClient
    .addUserMessage(broken.task.id, broken.sessionId, probe)
    .catch((error: unknown) => {
      expect(String(error)).toMatch(/recovery|delivery|unresolved/i);
    });
  const retry = page.getByTestId("recovery-retry-connection-button");
  const restored = page.getByText(RESTORED_NOTICE, { exact: true });
  await expect(retry.or(restored).first()).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(() =>
      traffic.frames
        .slice(firstProbeFrame)
        .some(
          (frame) =>
            frame.direction === "received" &&
            frame.action === "session.state_changed" &&
            frame.sessionId === broken.sessionId,
        ),
    )
    .toBe(true);
  // The new probe can reach the agent if automatic recovery already succeeded.
  // The saved instruction must never reach the agent again.
  const prompts = mockPrompts(broken.tracePath);
  if (prompts.length) {
    expect(prompts).toEqual([expect.stringContaining(probe)]);
    expect(prompts[0]).not.toContain(broken.promptMessage);
    await expect(restored).toBeVisible();
  }
}
