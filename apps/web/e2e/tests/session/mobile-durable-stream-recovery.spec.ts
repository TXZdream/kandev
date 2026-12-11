import { test } from "../../fixtures/test-base";
import { assertNoDocumentHorizontalOverflow } from "../../helpers/layout-assertions";
import { verifyNativeResumeClearsRecoveryNotice } from "../../helpers/native-resume-notice";

test("native resume clears the uncertain notice on a phone after reload", async ({
  testPage,
  apiClient,
  seedData,
  backend,
}) => {
  test.setTimeout(120_000);
  await verifyNativeResumeClearsRecoveryNotice(testPage, apiClient, seedData, backend.tmpDir);
  await assertNoDocumentHorizontalOverflow(testPage, "native resume notice");
});

// @covers AC-PLATFORM-DURABLE-AGENT-DELIVERY-006.8
test("legacy empty delivery fence exposes Resume without replaying the old prompt", async ({
  testPage,
  apiClient,
  seedData,
  backend,
}) => {
  test.setTimeout(120_000);
  await verifyNativeResumeClearsRecoveryNotice(testPage, apiClient, seedData, backend.tmpDir, true);
});

// @covers AC-PLATFORM-DURABLE-RESTART-RECONCILIATION-002.8
test("mobile: unproven SQL completion recovers without replay", async ({
  testPage,
  apiClient,
  seedData,
  backend,
}) => {
  test.setTimeout(120_000);
  await verifyNativeResumeClearsRecoveryNotice(
    testPage,
    apiClient,
    seedData,
    backend.tmpDir,
    "unproven",
  );
  await assertNoDocumentHorizontalOverflow(testPage, "unproven SQL completion recovery");
});

// @covers AC-PLATFORM-DURABLE-AGENT-DELIVERY-008.5
test("ordinary native resume surfaces recovery before first send and retains the draft", async ({
  testPage,
  apiClient,
  seedData,
  backend,
}) => {
  test.setTimeout(120_000);
  await verifyNativeResumeClearsRecoveryNotice(
    testPage,
    apiClient,
    seedData,
    backend.tmpDir,
    "readiness",
  );
});

// @covers AC-PLATFORM-DURABLE-AGENT-DELIVERY-006.8
test("mobile: cancelled prompt recovery remains reachable without an error record", async ({
  testPage,
  apiClient,
  seedData,
  backend,
}) => {
  test.skip(
    process.platform !== "linux",
    "isolated original-process death proof is Linux-specific",
  );
  await verifyNativeResumeClearsRecoveryNotice(
    testPage,
    apiClient,
    seedData,
    backend.tmpDir,
    "cancelled",
  );
});
