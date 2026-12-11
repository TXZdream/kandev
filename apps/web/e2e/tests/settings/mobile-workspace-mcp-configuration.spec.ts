import { checkMCPSetupInputs } from "../../helpers/mcp-setup-inputs";
import { checkRepositoryMCPPicker } from "../../helpers/mcp-picker-consistency";
import { test } from "../../fixtures/test-base";
import type { ApiClient } from "../../helpers/api-client";

const TEST_RUNTIME_PREFIX = "e2e-mcp-mobile-";

async function cleanupMCPServers(apiClient: ApiClient, workspaceId: string) {
  const servers = await apiClient.listMCPServers(workspaceId);
  for (const server of servers) {
    if (server.runtime_name.startsWith(TEST_RUNTIME_PREFIX)) {
      await apiClient.deleteMCPServer(workspaceId, server.id, server.revision);
    }
  }
}

test.describe("Workspace MCP configuration on mobile", () => {
  test.afterEach(async ({ apiClient, seedData }) => {
    await cleanupMCPServers(apiClient, seedData.workspaceId);
  });

  test("preserves arguments and configures values and scoped secret references", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await checkMCPSetupInputs(testPage, apiClient, seedData.workspaceId, true);
  });

  test("opens repository MCP choices through one disclosure", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await checkRepositoryMCPPicker(testPage, apiClient, seedData, true);
  });
});
