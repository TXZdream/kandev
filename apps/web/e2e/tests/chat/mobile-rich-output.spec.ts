import { test, expect } from "../../fixtures/test-base";
import { watchWs } from "../../helpers/causal-waits";
import {
  seedSizedImage,
  expectTouchTarget,
  expectImageDialogContained,
} from "./rich-output-image-helpers";
import {
  checkRichDiffPreview,
  RICH_OUTPUT_FILE,
  RICH_OUTPUT_FILE_CONTENT,
  RICH_OUTPUT_FILE_UPDATED_CONTENT,
  RICH_OUTPUT_IMAGE,
  reopenRichOutputPreviewWithCurrentContents,
  seedRichOutputTask,
} from "./rich-output-helpers";

// @covers AC-AGENTS-AGENT-RICH-OUTPUT-001.11
test("reopens the rich-output preview with current workspace contents", async ({
  testPage,
  apiClient,
  seedData,
  prCapture,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chrome", "mobile-only preview refresh");
  const watcher = watchWs(testPage);
  const session = await seedRichOutputTask({
    page: testPage,
    apiClient,
    seedData,
    title: "Mobile rich output preview refresh",
  });
  const report = session.activeChat().getByTestId("rich-output");
  const card = report.getByTestId("rich-output-file").filter({ hasText: RICH_OUTPUT_FILE });
  await expect(card).toHaveCount(1);
  await reopenRichOutputPreviewWithCurrentContents({
    card,
    repositoryPath: seedData.repositoryPath,
    watcher,
    touch: true,
  });
  await expect(card).toContainText(RICH_OUTPUT_FILE_UPDATED_CONTENT.trim());
  if (prCapture.capturing) {
    await card.scrollIntoViewIfNeeded();
    await expect(card).toBeInViewport();
    await prCapture.screenshot("phone-preview-refresh", {
      caption: "Phone rich-output text preview after reopening",
    });
  }
});

// @covers AC-AGENTS-AGENT-RICH-OUTPUT-002.4, AC-AGENTS-AGENT-RICH-OUTPUT-002.6
test("replays a historical CSV report without its source file", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  const session = await seedRichOutputTask({
    page: testPage,
    apiClient,
    seedData,
    title: "Historical rich output",
    historical: true,
  });
  const report = session.activeChat().getByTestId("rich-output");
  await expect(report).toHaveCount(1);
  await expect(report).toContainText("Historical health", { timeout: 30_000 });
  await expect(report.getByTestId("rich-output-chart-bar")).toContainText("Stored CSV sample");
  await expect(report.getByTestId("rich-output-metrics")).toContainText("38");
  await report.getByTestId("rich-output-file-preview-toggle").click();
  await expect(report).toContainText(RICH_OUTPUT_FILE_CONTENT.trim());
  await testPage.reload();
  await session.waitForLoad();
  await expect(session.activeChat().getByTestId("rich-output")).toContainText("Historical health");
});

// @covers AC-AGENTS-IMAGE-PREVIEW-EXPANSION-001.5
for (const size of [
  { width: 1, height: 1 },
  { width: 80, height: 1600 },
  { width: 1600, height: 128 },
]) {
  test(`mobile image inspection contains a ${size.width}x${size.height} image`, async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    const payload = await seedSizedImage(testPage, seedData.repositoryPath, size);
    const session = await seedRichOutputTask({
      page: testPage,
      apiClient,
      seedData,
      title: "Image inspection geometry",
      payload,
    });
    const trigger = session
      .activeChat()
      .getByRole("button", { name: `Open ${RICH_OUTPUT_IMAGE}`, exact: true });
    await expect(trigger).toBeVisible();
    await expectTouchTarget(trigger);
    await trigger.tap();
    const close = await expectImageDialogContained(testPage);
    await close.tap();
    await expect(testPage.getByRole("dialog")).toBeHidden();
    await expect(trigger).toBeFocused();
  });
}

test("switches diff preview layouts on the current page", async ({
  testPage,
  apiClient,
  seedData,
  prCapture,
}) => {
  await checkRichDiffPreview(testPage, apiClient, seedData);
  if (prCapture.capturing) {
    await testPage.getByTestId("rich-output-file").scrollIntoViewIfNeeded();
    await prCapture.screenshot("expanded-diff", {
      caption: "Automatically expanded side-by-side diff preview",
    });
  }
});
