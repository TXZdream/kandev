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
}) => {
  const watcher = watchWs(testPage);
  const session = await seedRichOutputTask({
    page: testPage,
    apiClient,
    seedData,
    title: "Rich output preview refresh",
  });
  const report = session.activeChat().getByTestId("rich-output");
  const card = report.getByTestId("rich-output-file").filter({ hasText: RICH_OUTPUT_FILE });
  await expect(card).toHaveCount(1);
  await reopenRichOutputPreviewWithCurrentContents({
    card,
    repositoryPath: seedData.repositoryPath,
    watcher,
    touch: false,
  });
  await expect(card).toContainText(RICH_OUTPUT_FILE_UPDATED_CONTENT.trim());
  if (prCapture.capturing) {
    await card.scrollIntoViewIfNeeded();
    await expect(card).toBeInViewport();
    await prCapture.screenshot("desktop-preview-refresh", {
      caption: "Desktop rich-output text preview after reopening",
    });
  }
});

test("renders complete chart geometry when device animation is disabled", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  await testPage.addInitScript(() => {
    window.localStorage.setItem("kandev.settings.richOutputAnimations", "false");
    // This case checks static Recharts geometry. The lazy plot mount has its
    // own coverage above; make visibility callbacks immediate here so the
    // animation assertion cannot race with an inner transcript scroll.
    class ImmediateIntersectionObserver {
      private readonly callback: IntersectionObserverCallback;

      constructor(callback: IntersectionObserverCallback) {
        this.callback = callback;
      }

      observe(target: Element) {
        this.callback(
          [
            {
              isIntersecting: true,
              intersectionRatio: 1,
              target,
              boundingClientRect: target.getBoundingClientRect(),
              intersectionRect: target.getBoundingClientRect(),
              rootBounds: null,
              time: performance.now(),
            } as IntersectionObserverEntry,
          ],
          this as unknown as IntersectionObserver,
        );
      }

      unobserve() {}
      disconnect() {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    Object.defineProperty(window, "IntersectionObserver", {
      configurable: true,
      value: ImmediateIntersectionObserver,
    });
  });
  const session = await seedRichOutputTask({
    page: testPage,
    apiClient,
    seedData,
    title: "Static desktop rich output",
  });
  const richOutput = session.activeChat().getByTestId("rich-output");
  const lineChart = richOutput.getByTestId("rich-output-chart-line");
  const barChart = richOutput.getByTestId("rich-output-chart-bar");
  const barPlot = barChart.getByTestId("rich-output-chart-plot");

  await expect(richOutput).toBeVisible({ timeout: 30_000 });
  await expect(barChart).toBeVisible({ timeout: 30_000 });
  await lineChart.scrollIntoViewIfNeeded();
  const line = lineChart.locator(".recharts-line-curve");
  await expect(line).toBeVisible({ timeout: 30_000 });
  await expect(line).toHaveAttribute("d", /^M[\d.,-]+[CL]/);
  await expect(line).not.toHaveAttribute("stroke-dasharray", /\d/);

  await barPlot.evaluate((element) =>
    element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }),
  );
  await expect(barPlot.locator("svg")).toBeVisible({ timeout: 30_000 });
  await expect(barPlot.locator(".recharts-bar-rectangle")).toHaveCount(6, {
    timeout: 30_000,
  });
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

// @covers AC-AGENTS-AGENT-RICH-OUTPUT-001.18, AC-AGENTS-AGENT-RICH-OUTPUT-002.8
test("narrow mouse-input layouts use phone composition and touch-sized controls", async ({
  testPage,
  apiClient,
  seedData,
}, testInfo) => {
  await testPage.setViewportSize({ width: 390, height: 844 });
  const session = await seedRichOutputTask({
    page: testPage,
    apiClient,
    seedData,
    title: "Narrow rich output",
  });
  expect(await testPage.evaluate(() => matchMedia("(pointer: fine)").matches)).toBe(true);
  const report = session.activeChat().getByTestId("rich-output");
  await expect(report).toHaveCount(1);
  const groups = report.getByTestId("rich-output-group");
  await expect(groups).toHaveCount(2);
  const [first, second] = await Promise.all([
    groups.nth(0).boundingBox(),
    groups.nth(1).boundingBox(),
  ]);
  expect(first).not.toBeNull();
  expect(second).not.toBeNull();
  expect(second!.y).toBeGreaterThan(first!.y + first!.height);
  const toggle = report.getByTestId("rich-output-file-preview-toggle");
  await toggle.scrollIntoViewIfNeeded();
  const box = await toggle.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await toggle.click();
  await expect(report).toContainText(RICH_OUTPUT_FILE_CONTENT.trim());
  await testPage.screenshot({ path: testInfo.outputPath("narrow-fine-pointer.png") });
});

// @covers AC-AGENTS-IMAGE-PREVIEW-EXPANSION-001.5
test("narrow fine-pointer image inspection retains touch-sized controls", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  await testPage.setViewportSize({ width: 390, height: 844 });
  await testPage.emulateMedia({ reducedMotion: "reduce" });
  const payload = await seedSizedImage(testPage, seedData.repositoryPath, { width: 1, height: 1 });
  const session = await seedRichOutputTask({
    page: testPage,
    apiClient,
    seedData,
    title: "Narrow image inspection",
    payload,
  });
  expect(await testPage.evaluate(() => matchMedia("(pointer: fine)").matches)).toBe(true);
  const trigger = session
    .activeChat()
    .getByRole("button", { name: `Open ${RICH_OUTPUT_IMAGE}`, exact: true });
  await expect(trigger).toBeVisible();
  await expectTouchTarget(trigger);
  await trigger.click();
  const close = await expectImageDialogContained(testPage);
  await close.click();
  await expect(testPage.getByRole("dialog")).toBeHidden();
  await expect(trigger).toBeFocused();
});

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
