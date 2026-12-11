import { test } from "../../fixtures/test-base";
import { checkDownload, checkGeometry, openDownloadPlan } from "./plan-download-helpers";

test("downloads the current Plan draft on a phone", async ({
  testPage,
  apiClient,
  seedData,
  prCapture,
}) => {
  test.setTimeout(120_000);
  await openDownloadPlan(testPage, apiClient, seedData, true);
  await checkGeometry(testPage, true);
  await prCapture.screenshot("plan-download-phone", {
    caption: "Download the current Plan draft on a phone.",
  });
  await checkDownload(testPage, true);
});
