import { assertCommentSurvivesForeground } from "./plan-comment-foreground-helpers";
import { test } from "../../fixtures/test-base";
import {
  assertPlainSendDuringRecovery,
  assertLegacyRecoveryPreservesDraft,
} from "./plan-comment-recovery-helpers";

test.describe("task-owned plan comments", () => {
  // @covers AC-TASKS-PLAN-COMMENTS-004.5, AC-TASKS-PLAN-COMMENTS-004.6
  for (const withPlan of [false, true]) {
    test(`plain Send survives failed comment reads ${withPlan ? "with" : "without"} a plan`, async ({
      testPage,
      apiClient,
      seedData,
    }) => {
      test.setTimeout(120_000);
      await assertPlainSendDuringRecovery(
        { testPage, apiClient, seedData, mobile: false },
        withPlan,
      );
    });
  }
  // @covers AC-TASKS-PLAN-COMMENTS-004.3, AC-TASKS-PLAN-COMMENTS-004.4, AC-TASKS-PLAN-COMMENTS-004.6
  test("automatically restores real feedback without submitting or losing the draft", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);
    await assertLegacyRecoveryPreservesDraft({ testPage, apiClient, seedData, mobile: false });
  });
});

// @covers AC-TASKS-PLAN-COMMENTS-001.9, AC-TASKS-PLAN-COMMENTS-001.10
for (const editing of [false, true]) {
  for (const failedRead of [false, true]) {
    test(`foreground refresh preserves ${editing ? "edited" : "new"} comment on ${failedRead ? "failure" : "success"}`, async ({
      testPage,
      apiClient,
      seedData,
    }) => {
      test.setTimeout(120_000);
      await assertCommentSurvivesForeground({
        testPage,
        apiClient,
        seedData,
        mobile: false,
        editing,
        failedRead,
      });
    });
  }
}
