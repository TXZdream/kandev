import { resetSeedRepositoryCheckout, test, expect } from "../../fixtures/test-base";
import { dwell, waitForHttp, watchWs } from "../../helpers/causal-waits";
import { waitForAgentMessage } from "../../helpers/session";
import { waitForFiniteAnimations } from "../../helpers/pr-capture";
import {
  enableTurnChangedFiles,
  readTurnChangeHistory,
  seedTurnHistoryConflictTask,
  waitForTurnChangeCount,
} from "./turn-changed-files-helpers";

test.use({ trace: "retain-on-failure" });

test.describe("mobile turn change history integrity", () => {
  test.describe.configure({ timeout: 120_000 });

  test("hides an unavailable history comparison before and after reload", async ({
    testPage,
    apiClient,
    seedData,
    backend,
    prCapture,
  }) => {
    const restorePreference = await enableTurnChangedFiles(apiClient);
    const ws = watchWs(testPage);
    try {
      resetSeedRepositoryCheckout(seedData, backend.tmpDir);
      const { session, sessionId } = await seedTurnHistoryConflictTask(
        testPage,
        apiClient,
        seedData,
      );
      await waitForTurnChangeCount(apiClient, sessionId, 1);
      const unavailableSummary = ws.waitForEvent("session.turn.changes.updated", {
        where: (payload) => {
          const changeSet = payload.change_set as { availability?: string } | undefined;
          return payload.session_id === sessionId && changeSet?.availability === "unavailable";
        },
      });
      await session.sendMessageViaButton("/e2e:turn-history-conflict");
      await waitForAgentMessage(apiClient, sessionId, "turn-history-conflict complete");
      const reply = session.chat.getByText("turn-history-conflict complete", { exact: false });
      await expect(reply).toBeVisible();
      await session.waitForChatIdle();
      await waitForTurnChangeCount(apiClient, sessionId, 2);
      await unavailableSummary;

      const history = await readTurnChangeHistory(apiClient, sessionId);
      const turn = [...(history.change_sets ?? [])].sort(
        (left, right) => right.turn_ordinal - left.turn_ordinal,
      )[0];
      expect(turn?.availability).toBe("unavailable");
      expect(turn?.reason).toBe("history_conflict");

      const chat = session.activeChat();
      await expect(chat.locator(`[data-change-set-id="${turn!.id}"]`)).toHaveCount(0);
      await dwell(
        testPage,
        500,
        "negative-assertion",
        "an unavailable history summary must never render a phone transcript card",
      );
      await expect(chat.locator(`[data-change-set-id="${turn!.id}"]`)).toHaveCount(0);
      expect(
        await testPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      if (prCapture.capturing) {
        await reply.scrollIntoViewIfNeeded();
        await waitForFiniteAnimations(reply);
        await prCapture.screenshot("turn-history-unavailable-phone", {
          caption: "Phone unavailable history comparison omits the turn card",
        });
      }

      const historyLoaded = waitForHttp(testPage, "GET", /\/turn-changes$/);
      await testPage.reload();
      await historyLoaded;
      await session.waitForLoad();
      await session.waitForChatIdle();
      const reloadedChat = session.activeChat();
      await expect(
        reloadedChat.getByText("turn-history-conflict complete", { exact: false }),
      ).toBeVisible();
      await expect(reloadedChat.locator(`[data-change-set-id="${turn!.id}"]`)).toHaveCount(0);
    } finally {
      await restorePreference();
    }
  });
});
