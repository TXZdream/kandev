import type { ConsoleMessage, Page, Route } from "@playwright/test";
import { expect, test } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";

const SETTINGS_URL = "/settings/system/updates";
const SETTINGS_CHUNK_GLOB = "**/assets/settings-routes-*.js";
const SETTINGS_CHUNK_PATH = /^\/assets\/settings-routes-[A-Za-z0-9_-]+\.js$/;

type BrowserIssue = {
  kind: "console" | "pageerror";
  text: string;
  url: string;
};

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function assertSettingsChunk(route: Route) {
  const pathname = new URL(route.request().url()).pathname;
  expect(pathname).toMatch(SETTINGS_CHUNK_PATH);
  expect(pathname).not.toMatch(/\/(?:index|main)-[A-Za-z0-9_-]+\.js$/);
}

function watchBrowserIssues(page: Page) {
  const issues: BrowserIssue[] = [];
  page.on("pageerror", (error) => {
    issues.push({ kind: "pageerror", text: error.message, url: "" });
  });
  page.on("console", (message: ConsoleMessage) => {
    const text = message.text();
    const isCriticalWarning =
      /maximum update depth/i.test(text) || /result of getSnapshot should be cached/i.test(text);
    if (message.type() !== "error" && !isCriticalWarning) return;
    issues.push({
      kind: "console",
      text,
      url: message.location().url,
    });
  });
  return issues;
}

function expectNoUnexpectedIssues(
  issues: BrowserIssue[],
  allowConsole: (issue: BrowserIssue) => boolean = () => false,
) {
  const unexpected = issues.filter((issue) => issue.kind === "pageerror" || !allowConsole(issue));
  expect(unexpected, JSON.stringify(unexpected, null, 2)).toEqual([]);
}

function isExpectedPersistentChunkConsole(issue: BrowserIssue) {
  if (issue.kind !== "console") return false;
  const signal = `${issue.text}\n${issue.url}`;
  const failedSettingsChunk =
    /settings-routes-[A-Za-z0-9_-]+\.js/i.test(signal) &&
    /failed to load resource|dynamically imported module|module script/i.test(signal);
  const containedRouteFailure =
    /\[app\] route render failed/i.test(issue.text) &&
    /dynamically imported module|settings-routes-/i.test(issue.text);
  return failedSettingsChunk || containedRouteFailure;
}

function trackSettingsDocuments(page: Page) {
  let requests = 0;
  page.on("request", (request) => {
    if (
      request.isNavigationRequest() &&
      request.frame() === page.mainFrame() &&
      new URL(request.url()).pathname === SETTINGS_URL
    ) {
      requests += 1;
    }
  });
  return () => requests;
}

test.describe("Mobile SPA resilience", () => {
  test("shows accessible loading while the fingerprinted Settings chunk is delayed", async ({
    testPage,
  }) => {
    const issues = watchBrowserIssues(testPage);
    const chunkObserved = deferred();
    const releaseChunk = deferred();

    await testPage.route(SETTINGS_CHUNK_GLOB, async (route) => {
      assertSettingsChunk(route);
      chunkObserved.resolve();
      await releaseChunk.promise;
      await route.continue();
    });

    const navigation = testPage.goto(SETTINGS_URL);
    try {
      await chunkObserved.promise;
      await expect(
        testPage.getByRole("status").filter({ hasText: "Loading Settings…" }),
      ).toBeVisible();
    } finally {
      releaseChunk.resolve();
    }

    await navigation;
    await expect(testPage.getByTestId("system-page-title")).toHaveText("Updates");
    expectNoUnexpectedIssues(issues);
  });

  test("stops after one guarded reload and shows touch-safe route recovery", async ({
    testPage,
  }) => {
    const issues = watchBrowserIssues(testPage);
    const documentRequests = trackSettingsDocuments(testPage);
    let chunkRequests = 0;

    await testPage.route(SETTINGS_CHUNK_GLOB, async (route) => {
      assertSettingsChunk(route);
      chunkRequests += 1;
      await route.abort("failed");
    });

    await testPage.goto(SETTINGS_URL);
    const recovery = testPage.getByRole("alert").filter({ hasText: "This page couldn’t load." });
    await expect(recovery).toBeVisible();

    const reloadAction = recovery.getByRole("button", { name: "Reload" });
    await expect(reloadAction).toBeVisible();
    const reloadBox = await reloadAction.boundingBox();
    expect(reloadBox, "Reload action has no rendered hitbox").not.toBeNull();
    expect(reloadBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await assertNoDocumentHorizontalOverflow(testPage, "mobile route recovery");
    await expect(testPage.locator("#root")).toContainText("This page couldn’t load.");
    expect(chunkRequests).toBe(2);
    expect(documentRequests()).toBe(2);
    expectNoUnexpectedIssues(issues, isExpectedPersistentChunkConsole);
  });
});
