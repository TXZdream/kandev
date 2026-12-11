import { checkMCPOriginSections } from "../../helpers/mcp-origin-sections";
import { checkMCPSessionClarity } from "../../helpers/mcp-session-clarity";
import { checkMCPSelectionRefresh } from "../../helpers/mcp-selection-refresh";
import { test } from "../../fixtures/test-base";
import { checkMCPSelectionRejection } from "../../helpers/mcp-selection-feedback";
import type { ApiClient } from "../../helpers/api-client";
import { useRegularMode } from "../../helpers/regular-mode";

useRegularMode();

const TEST_RUNTIME_PREFIX = "e2e-mcp-mobile-task-";

async function cleanupMCPServers(apiClient: ApiClient, workspaceId: string) {
  const servers = await apiClient.listMCPServers(workspaceId);
  for (const server of servers) {
    if (server.runtime_name.startsWith(TEST_RUNTIME_PREFIX)) {
      await apiClient.deleteMCPServer(workspaceId, server.id, server.revision);
    }
  }
}

test.describe("Task MCP selection on mobile", () => {
  test("groups MCP origins and enriches session choices", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    test.setTimeout(120_000);
    await checkMCPOriginSections({ page: testPage, apiClient, seedData, mobile: true });
  });

  // @covers AC-AGENTS-WORKSPACE-MCP-CONFIGURATION-006.13
  test("clarifies deferred session customization", async ({ testPage, apiClient, seedData }) => {
    await checkMCPSessionClarity({ page: testPage, apiClient, seedData });
  });
  // @covers AC-PLATFORM-BACKEND-RESTART-PAGE-RECOVERY-001.9, AC-PLATFORM-BACKEND-RESTART-PAGE-RECOVERY-001.11
  for (const stale of [false, true]) {
    test(
      stale
        ? "shows one recovery surface for stale MCP selections"
        : "keeps ordinary MCP authorization failures local",
      async ({ testPage, apiClient, seedData }) => {
        test.setTimeout(120_000);
        await checkMCPSelectionRejection({
          page: testPage,
          apiClient,
          seedData,
          stale,
          mobile: true,
        });
      },
    );
  }

  test("retains focused MCP choices through pending background refreshes", async ({
    testPage,
    apiClient,
    seedData,
  }) => {
    await checkMCPSelectionRefresh({ page: testPage, apiClient, seedData, mobile: true });
  });

  let baseline: { profile: string[]; repository: string[] };
  test.beforeEach(async ({ apiClient, seedData, testPage }) => {
    void testPage;
    baseline = {
      profile: (
        await apiClient.getMCPSelections("profile", seedData.agentProfileId, seedData.workspaceId)
      ).definition_ids,
      repository: (
        await apiClient.getMCPSelections("repository", seedData.repositoryId, seedData.workspaceId)
      ).definition_ids,
    };
  });
  test.afterEach(async ({ apiClient, seedData }) => {
    if (baseline) {
      await apiClient.replaceMCPSelections(
        "profile",
        seedData.agentProfileId,
        seedData.workspaceId,
        baseline.profile,
      );
      await apiClient.replaceMCPSelections(
        "repository",
        seedData.repositoryId,
        seedData.workspaceId,
        baseline.repository,
      );
    }
    await cleanupMCPServers(apiClient, seedData.workspaceId);
  });
});
