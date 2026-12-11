import { test } from "../../fixtures/test-base";
import { exerciseLiveDeliveryRecordBlock } from "../../helpers/delivery-record-recovery";

test("shows a new delivery block without reloading the chat", async ({
  testPage,
  apiClient,
  seedData,
  backend,
}, testInfo) => {
  await exerciseLiveDeliveryRecordBlock({
    page: testPage,
    apiClient,
    seedData,
    backend,
    testInfo,
    mobile: false,
  });
});
