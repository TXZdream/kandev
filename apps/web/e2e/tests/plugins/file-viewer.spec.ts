import { test } from "../../fixtures/test-base";
import { fileViewerFlow } from "./file-viewer-flow";
test("desktop rich-output file preview renders through the viewer plugin", async ({
  testPage,
  apiClient,
  seedData,
  backend,
}) => {
  test.setTimeout(120000);
  await fileViewerFlow({ testPage, apiClient, seedData, backend });
});
