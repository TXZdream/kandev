import { type Locator, type Page } from "@playwright/test";
import { test, expect } from "../../fixtures/test-base";
import type { SeedData } from "../../fixtures/test-base";
import type { ApiClient } from "../../helpers/api-client";
import { waitForSessionDone } from "../../helpers/session";
import { SessionPage } from "../../pages/session-page";
import { mockTurnGate } from "../../helpers/mock-turn-gate";

type ReaderGestureElement = HTMLElement & {
  readerGestureProbe?: { events: string[]; controller: AbortController };
};

async function scrollMobileReaderIntoHistory(page: Page, list: Locator): Promise<number> {
  const client = await page.context().newCDPSession(page);
  let touching = false;
  let events: string[] = [];
  try {
    await list.evaluate((element: ReaderGestureElement) => {
      const probe = { events: [] as string[], controller: new AbortController() };
      element.readerGestureProbe = probe;
      for (const type of ["touchstart", "touchmove", "touchend"]) {
        element.addEventListener(
          type,
          (event) => {
            if (event.isTrusted) probe.events.push(type);
          },
          { capture: true, signal: probe.controller.signal },
        );
      }
    });
    const box = await list.boundingBox();
    if (!box) throw new Error("Mobile transcript has no reading viewport");
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 4 };
    touching = true;
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...point, y: point.y + box.height / 2 }],
    });
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    touching = false;
  } finally {
    try {
      if (touching)
        await client.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    } finally {
      try {
        events = await list.evaluate((element: ReaderGestureElement) => {
          const probe = element.readerGestureProbe;
          probe?.controller.abort();
          delete element.readerGestureProbe;
          return probe?.events ?? [];
        });
      } finally {
        await client.detach();
      }
    }
  }
  expect(events).toEqual(["touchstart", "touchmove", "touchend"]);
  await expect
    .poll(() => list.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop))
    .toBeGreaterThan(100);
  let previousGeometry = "";
  let stableReads = 0;
  let settledGeometry = [-1, 0, 0];
  await expect
    .poll(
      async () => {
        const geometry = await list.evaluate((el) => [
          el.scrollTop,
          el.scrollHeight,
          el.clientHeight,
        ]);
        const key = geometry.join(":");
        stableReads = key === previousGeometry ? stableReads + 1 : 0;
        previousGeometry = key;
        settledGeometry = geometry;
        return stableReads;
      },
      { intervals: [100], message: "Mobile reading position and geometry should settle" },
    )
    .toBeGreaterThanOrEqual(3);
  const [top, height, viewportHeight] = settledGeometry;
  expect(top).toBeGreaterThan(100);
  expect(height - viewportHeight - top).toBeGreaterThan(100);
  return top;
}

/**
 * Seed a task whose mock-agent script emits enough distinct messages to
 * overflow the chat list, then open it and wait for the turn to finish.
 * Mirrors `auto-scroll-toggle.spec.ts`'s desktop fixture — kept as a
 * separate local copy rather than a shared import so this mobile-only file
 * stays self-contained (mobile specs live in their own Playwright project).
 */
async function seedOverflowingTask(
  testPage: Page,
  apiClient: ApiClient,
  seedData: SeedData,
  title: string,
  messageCount = 30,
): Promise<SessionPage> {
  const script = Array.from(
    { length: messageCount },
    (_, i) =>
      `e2e:message("Filler message ${i + 1} - lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua")`,
  ).join("\n");

  const task = await apiClient.createTaskWithAgent(
    seedData.workspaceId,
    title,
    seedData.agentProfileId,
    {
      description: script,
      workflow_id: seedData.workflowId,
      workflow_step_id: seedData.startStepId,
      repository_ids: [seedData.repositoryId],
    },
  );
  if (!task.session_id) throw new Error("createTaskWithAgent did not return a session_id");

  await waitForSessionDone(
    apiClient,
    task.id,
    task.session_id,
    "mobile overflow seed session should finish before opening the transcript",
  );
  await testPage.goto(`/t/${task.id}`);
  const session = new SessionPage(testPage);
  await session.waitForLoad();
  await session.waitForChatIdle({ timeout: 30_000 });
  return session;
}

test.describe("Mobile transcript auto-scroll toggle", () => {
  test.describe.configure({ timeout: 120_000 });

  test("can be hidden without changing the mobile transcript auto-scroll default", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await apiClient.saveUserSettings({ show_transcript_auto_scroll_control: false });
    const session = await seedOverflowingTask(
      testPage,
      apiClient,
      seedData,
      "Mobile Auto-scroll Toggle Hidden",
    );
    const list = session.activeChat().locator(".chat-message-list");
    await expect
      .poll(async () => list.evaluate((el) => el.scrollHeight - el.clientHeight), {
        timeout: 15_000,
        message: "Waiting for chat to overflow",
      })
      .toBeGreaterThan(200);

    await expect(session.chatStatusBar().getByTestId("auto-scroll-toggle-button")).toHaveCount(0);
    await expect
      .poll(async () => list.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
      .toBeLessThan(25);
  });

  test("is reachable and toggles by touch", async ({ testPage, apiClient, seedData }) => {
    const session = await seedOverflowingTask(
      testPage,
      apiClient,
      seedData,
      "Mobile Auto-scroll Toggle Reachable",
      2,
    );

    const toggle = session.chatStatusBar().getByTestId("auto-scroll-toggle-button");
    await expect(toggle).toBeVisible({ timeout: 10_000 });
    await expect(toggle).toBeInViewport();
    await expect(toggle).toBeEnabled();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");

    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");

    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
  });

  test("disabling freezes the position and suppresses auto-scroll for new messages in the mobile chat layout", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const session = await seedOverflowingTask(
      testPage,
      apiClient,
      seedData,
      "Mobile Auto-scroll Toggle Freeze",
    );

    const activeChat = session.activeChat();
    const list = activeChat.locator(".chat-message-list");
    await expect(list).toHaveCount(1);
    await expect
      .poll(async () => list.evaluate((el) => el.scrollHeight - el.clientHeight), {
        timeout: 15_000,
        message: "Waiting for chat to overflow",
      })
      .toBeGreaterThan(200);

    const targetScrollTop = await scrollMobileReaderIntoHistory(testPage, list);
    expect(targetScrollTop).toBeGreaterThan(100);

    const toggle = session.chatStatusBar().getByTestId("auto-scroll-toggle-button");
    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");

    expect(Math.abs((await list.evaluate((el) => el.scrollTop)) - targetScrollTop)).toBeLessThan(
      10,
    );

    // A brand-new message arrives while scrolled away from the bottom and
    // disabled — the view must not jump.
    const marker = "New content while disabled on mobile";
    await session.sendMessageViaButton(`e2e:message("${marker}")`);
    await expect(activeChat.getByText(marker, { exact: true }).last()).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(async () => list.evaluate((el) => el.scrollTop), { timeout: 2_000 })
      .toBeLessThan(targetScrollTop + 10);
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(targetScrollTop - 10);
  });

  test("enabled auto-scroll stays at the bottom for live messages on mobile", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const session = await seedOverflowingTask(
      testPage,
      apiClient,
      seedData,
      "Mobile Auto-scroll Toggle Enabled Live Message",
    );
    const activeChat = session.activeChat();
    const list = activeChat.locator(".chat-message-list");
    await expect
      .poll(async () => list.evaluate((el) => el.scrollHeight - el.clientHeight), {
        timeout: 15_000,
        message: "Waiting for chat to overflow",
      })
      .toBeGreaterThan(200);

    const toggle = session.chatStatusBar().getByTestId("auto-scroll-toggle-button");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");

    const marker = "New content while enabled on mobile";
    await session.sendMessageViaButton(`e2e:message("${marker}")`);
    await expect(activeChat.getByText(marker, { exact: false }).last()).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(async () => list.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight), {
        timeout: 5_000,
        message: "enabled mobile auto-scroll should stay at the bottom after live content",
      })
      .toBeLessThan(10);
  });

  test("disabling from the bottom freezes the view when new content arrives", async ({
    testPage,
    apiClient,
    seedData,
    backend,
  }) => {
    const session = await seedOverflowingTask(
      testPage,
      apiClient,
      seedData,
      "Mobile Auto-scroll Toggle Bottom Anchor",
    );
    const activeChat = session.activeChat();
    const list = activeChat.locator(".chat-message-list");
    // Establish the true-bottom precondition after the mobile sticky prompt
    // bar has joined the scroll layout.
    await expect
      .poll(
        async () =>
          list.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
            return el.scrollHeight - el.scrollTop - el.clientHeight;
          }),
        {
          timeout: 5_000,
          message: "expected to be at the bottom before disabling",
        },
      )
      .toBeLessThan(5);

    const toggle = session.chatStatusBar().getByTestId("auto-scroll-toggle-button");
    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");

    const frozenScrollTop = await list.evaluate((el) => el.scrollTop);
    const marker = "New content while disabled at bottom on mobile";
    const gate = mockTurnGate(backend.tmpDir, marker);
    try {
      await session.sendMessageViaButton(gate.prompt);
      await expect(
        activeChat.getByText("Queue blocking turn started", { exact: true }),
      ).toBeVisible();
      // Hold the response until the submitted prompt's scroll position settles.
      await list.evaluate(async (el) => {
        let previous = el.scrollTop;
        let stableFrames = 0;
        for (let frame = 0; frame < 30; frame++) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const current = el.scrollTop;
          stableFrames = Math.abs(current - previous) <= 0.5 ? stableFrames + 1 : 0;
          previous = current;
          if (stableFrames === 3) return current;
        }
        throw new Error("transcript scroll position did not settle after prompt submission");
      });
      const markerMessages = activeChat.getByText(marker, { exact: false });
      await expect(markerMessages).toHaveCount(1);
      await gate.release();
      await expect(markerMessages).toHaveCount(2, { timeout: 15_000 });
      await expect(activeChat.getByText(marker, { exact: false }).last()).toBeVisible({
        timeout: 15_000,
      });

      await expect
        .poll(
          async () =>
            list.evaluate(
              (el, expectedScrollTop) => Math.abs(el.scrollTop - expectedScrollTop),
              frozenScrollTop,
            ),
          { timeout: 2_000 },
        )
        .toBeLessThanOrEqual(2);
    } finally {
      await gate.release();
    }
  });

  test("follows a live turn from the bottom, then pauses after a small upward touch", async ({
    testPage,
    apiClient,
    seedData,
    prCapture,
  }) => {
    await testPage.emulateMedia({ reducedMotion: "reduce" });
    const session = await seedOverflowingTask(
      testPage,
      apiClient,
      seedData,
      "Mobile transcript live follow intent",
    );
    const activeChat = session.activeChat();
    const list = activeChat.locator(".chat-message-list");
    await expect
      .poll(async () =>
        list.evaluate((element) => element.scrollHeight - element.scrollTop - element.clientHeight),
      )
      .toBeLessThan(5);

    await session.sendMessageViaButton(
      'e2e:message("MOBILE-LIVE-FOLLOW-START")\ne2e:delay(2500)\ne2e:message("MOBILE-LIVE-FOLLOW-TAIL")',
    );
    const agentMessages = activeChat.getByTestId("agent-message-highlight");
    await expect(
      agentMessages.getByText("MOBILE-LIVE-FOLLOW-START", { exact: false }),
    ).toBeVisible();
    const runningStatus = list.getByRole("status", { name: "Agent is running" });
    await expect(runningStatus).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(async () =>
        list.evaluate((element) => element.scrollHeight - element.scrollTop - element.clientHeight),
      )
      .toBeLessThan(5);
    const listBox = await list.boundingBox();
    const statusBox = await runningStatus.boundingBox();
    expect(listBox).not.toBeNull();
    expect(statusBox).not.toBeNull();
    expect(statusBox!.y).toBeGreaterThanOrEqual(listBox!.y - 1);
    expect(statusBox!.y + statusBox!.height).toBeLessThanOrEqual(listBox!.y + listBox!.height + 1);

    const startTop = await list.evaluate((element) => element.scrollTop);
    const box = await list.boundingBox();
    expect(box).not.toBeNull();
    await list.evaluate((element) => {
      const events = ((
        window as Window & { __transcriptTouchEvents?: { start: number; move: number } }
      ).__transcriptTouchEvents = { start: 0, move: 0 });
      element.addEventListener("touchstart", () => events.start++, { capture: true });
      element.addEventListener("touchmove", () => events.move++, { capture: true });
    });
    const scrollEnded = list.evaluate(
      (element) =>
        new Promise<void>((resolve) => {
          element.addEventListener("scrollend", () => resolve(), { once: true });
        }),
    );
    const client = await testPage.context().newCDPSession(testPage);
    const point = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...point, y: point.y + 30 }],
    });
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await client.detach();
    await scrollEnded;
    const touchEvents = await testPage.evaluate(
      () =>
        (
          window as Window & {
            __transcriptTouchEvents?: { start: number; move: number };
          }
        ).__transcriptTouchEvents,
    );
    expect(touchEvents?.start).toBeGreaterThan(0);
    expect(touchEvents?.move).toBeGreaterThan(0);
    await expect
      .poll(async () => startTop - (await list.evaluate((element) => element.scrollTop)))
      .toBeGreaterThan(5);
    const readerTop = await list.evaluate((element) => element.scrollTop);

    await expect(agentMessages.getByText("MOBILE-LIVE-FOLLOW-TAIL", { exact: false })).toBeVisible({
      timeout: 10_000,
    });
    await expect
      .poll(
        async () => Math.abs((await list.evaluate((element) => element.scrollTop)) - readerTop),
        {
          timeout: 2_000,
          message: "new live output must not pull a phone reader back to the latest message",
        },
      )
      .toBeLessThanOrEqual(3);
    await prCapture.screenshot("held-reading-phone", {
      caption: "Phone transcript retains the reading position after upward touch and new output.",
    });
  });
});
