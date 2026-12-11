import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import type { SeedData } from "../fixtures/test-base";
import type { ApiClient } from "./api-client";
import type { ConversationSearchResponse } from "../../lib/types/conversation-search";
import { SessionPage } from "../pages/session-page";
import { KanbanPage } from "../pages/kanban-page";
import { dwell } from "./causal-waits";
import { observeReadTraffic, sessionReadState } from "./unread-divider";

export async function waitForIndexedConversation(
  api: ApiClient,
  workspaceId: string,
  query: string,
  expected: { sessionId: string; messageId: string },
) {
  const params = new URLSearchParams({ query, limit: "20" });
  await expect
    .poll(
      async () => {
        const response = await api.rawRequest(
          "GET",
          `/api/v1/workspaces/${workspaceId}/tasks/conversations?${params}`,
        );
        expect(response.ok).toBe(true);
        const result = (await response.json()) as ConversationSearchResponse;
        return (
          result.state === "ready" &&
          result.tasks.some(
            (task) =>
              task.conversation_match?.session_id === expected.sessionId &&
              task.conversation_match.message_id === expected.messageId,
          )
        );
      },
      { timeout: 30_000, message: "Waiting for the seeded conversation to be indexed" },
    )
    .toBe(true);
}

export async function selectCommandTask(page: Page, query: string, conversation = false) {
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.press(`${modifier}+k`);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox").fill(query);
  const option = dialog.getByRole("option").filter({ hasText: query });
  await expect(option).toHaveCount(1);
  if (conversation) await expect(option).toHaveAttribute("data-conversation", "true");
  if ((page.viewportSize()?.width ?? 1280) < 768) await option.tap();
  else await option.click();
}

/** Hold request dispatch, not a captured DTO: the released GET snapshots the new primary. */
async function holdTaskIdentityDispatch(page: Page, taskId: string) {
  const gate = Promise.withResolvers<void>();
  const queued = Promise.withResolvers<void>();
  const pattern = `**/api/v1/tasks/${taskId}`;
  const running = new Set<Promise<void>>();
  const handle = async (route: import("@playwright/test").Route) => {
    queued.resolve();
    await gate.promise;
    const response = await route.fetch();
    await route.fulfill({ response });
  };
  const handler = (route: import("@playwright/test").Route) => {
    const work = handle(route).finally(() => running.delete(work));
    running.add(work);
    return work;
  };
  await page.route(pattern, handler);
  return {
    queued: queued.promise,
    release: () => gate.resolve(),
    dispose: async () => {
      gate.resolve();
      while (running.size) await Promise.all([...running]);
      await page.unroute(pattern, handler);
    },
  };
}

async function seedRoutePrimary(api: ApiClient, seed: SeedData, taskId: string) {
  const primary = await api.seedTaskSession(taskId, {
    sessionId: randomUUID(),
    agentProfileId: seed.agentProfileId,
    state: "WAITING_FOR_INPUT",
  });
  const tail = await api.seedSessionMessage(primary.session_id, {
    type: "message",
    content: "New authoritative primary conversation",
  });
  return { primary, tail };
}

async function openPrimaryPreview(actor: Page, taskId: string, sessionId: string) {
  await actor.goto(`/board?taskId=${taskId}&sessionId=${sessionId}`);
  await expect(
    actor.getByTestId("task-preview-panel").locator('[data-testid="session-chat"]:visible'),
  ).toHaveAttribute("data-session-id", sessionId);
}

export async function expectPrimarySwapDuringRouteAdmission(
  page: Page,
  actor: Page,
  api: ApiClient,
  seed: SeedData,
  options: { createAfterMembership?: boolean; explicitMember?: boolean } = {},
) {
  await api.saveUserSettings({ enable_preview_on_click: true });
  const title = `primaryswap${randomUUID().replaceAll("-", "")}`;
  const task = await api.seedTask(seed.workspaceId, title, {
    workflow_id: seed.workflowId,
    workflow_step_id: seed.startStepId,
  });
  const previous = await api.seedTaskSession(task.task_id, {
    sessionId: randomUUID(),
    agentProfileId: seed.agentProfileId,
    state: "WAITING_FOR_INPUT",
  });
  let prepared = options.createAfterMembership
    ? null
    : await seedRoutePrimary(api, seed, task.task_id);
  const requested = options.explicitMember ? prepared : null;
  let query = title;
  if (requested) {
    query = `explicitmember${randomUUID().replaceAll("-", "")}`;
    requested.tail = await api.seedSessionMessage(requested.primary.session_id, {
      type: "message",
      content: query,
    });
    await waitForIndexedConversation(api, seed.workspaceId, query, {
      sessionId: requested.primary.session_id,
      messageId: requested.tail.messageId,
    });
  }
  await api.seedSessionMessage(previous.session_id, {
    type: "message",
    content: "Former primary conversation",
  });
  await api.setPrimarySession(previous.session_id);
  if (prepared) await openPrimaryPreview(actor, task.task_id, prepared.primary.session_id);
  await new KanbanPage(page).goto(seed.workspaceId);
  const reads = observeReadTraffic(page);
  const gate = await holdTaskIdentityDispatch(page, task.task_id);
  try {
    const started = await page.evaluate(() => performance.timeOrigin);
    const membership = page.waitForResponse(
      (response) => new URL(response.url()).pathname === `/api/v1/tasks/${task.task_id}/sessions`,
    );
    await selectCommandTask(page, query, !!requested);
    await gate.queued;
    const old = (await (await membership).json()) as {
      sessions: Array<{ id: string; is_primary: boolean }>;
    };
    expect(old.sessions.find((session) => session.is_primary)?.id).toBe(previous.session_id);
    if (!prepared || requested) {
      if (!prepared) expect(old.sessions.map((row) => row.id)).toEqual([previous.session_id]);
      prepared = await seedRoutePrimary(api, seed, task.task_id);
      await openPrimaryPreview(actor, task.task_id, prepared.primary.session_id);
    }
    const { primary } = prepared;
    const preview = actor.getByTestId("task-preview-panel");
    await preview
      .getByTestId(`preview-session-tab-${primary.session_id}`)
      .click({ button: "right" });
    await actor.getByRole("menuitem", { name: "Set as Primary", exact: true }).click();
    await expect
      .poll(
        async () =>
          (await api.listTaskSessions(task.task_id)).sessions.find((session) => session.is_primary)
            ?.id,
      )
      .toBe(primary.session_id);
    expect((await sessionReadState(api, previous.session_id)).cursor).toBeNull();
    expect((await sessionReadState(api, primary.session_id)).cursor).toBeNull();
    const failedRefresh = `**/api/v1/tasks/${task.task_id}/sessions*`;
    if (requested)
      await page.route(
        failedRefresh,
        (route) =>
          route.fulfill({ status: 503, json: { error: "Primary-only refresh unavailable" } }),
        { times: 1 },
      );
    const taskResponse = page.waitForResponse(
      (response) => new URL(response.url()).pathname === `/api/v1/tasks/${task.task_id}`,
    );
    gate.release();
    expect(
      ((await (await taskResponse).json()) as { primary_session_id: string }).primary_session_id,
    ).toBe(primary.session_id);
    const target = requested ?? prepared;
    await expectReadInRoute(page, api, {
      targetId: target.primary.session_id,
      targetTail: target.tail.messageId,
      targetText: requested ? query : "New authoritative primary conversation",
      unreadIds: requested ? [previous.session_id, primary.session_id] : [previous.session_id],
      reads,
      started,
    });
  } finally {
    await gate.dispose();
  }
}

async function expectReadInRoute(
  page: Page,
  api: ApiClient,
  entry: {
    targetId: string;
    targetTail: string;
    targetText: string;
    unreadIds: string[];
    reads: ReturnType<typeof observeReadTraffic>;
    started: number;
  },
) {
  const viewer = new SessionPage(page);
  await expect(viewer.activeChat()).toHaveAttribute("data-session-id", entry.targetId);
  await expect(viewer.activeChat().getByText(entry.targetText, { exact: true })).toBeVisible();
  await expect
    .poll(async () => (await sessionReadState(api, entry.targetId)).cursor)
    .toBe(entry.targetTail);
  await dwell(page, 1500, "negative-assertion", "Unrequested route siblings must remain unread");
  for (const id of entry.unreadIds) {
    expect((await sessionReadState(api, id)).cursor).toBeNull();
    expect(entry.reads.markReads.filter((read) => read.sessionId === id)).toEqual([]);
  }
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(entry.started);
}
