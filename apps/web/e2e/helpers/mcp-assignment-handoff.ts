import { expect, type Page } from "@playwright/test";
import type { ApiClient } from "./api-client";
import type { SeedData } from "../fixtures/test-base";

// @covers AC-AGENTS-MCP-ASSIGNMENT-003.1, AC-AGENTS-MCP-ASSIGNMENT-003.2, AC-AGENTS-MCP-ASSIGNMENT-003.4
export async function checkAssignmentRecovery(page: Page, api: ApiClient, seed: SeedData) {
  const definition = await api.createMCPServer(seed.workspaceId, {
    runtime_name: "e2e-assignment-recovery",
    display_name: "Saved recovery tools",
    execution_mode: "remote",
    transport: "http",
    configuration: { url: "https://mcp.example.test/docs" },
  });
  let revision = definition.revision;
  const endpoint = `**/api/v1/workspaces/${seed.workspaceId}/repositories*`;
  let failRead = true;
  try {
    await page.goto(`/settings/workspaces/${seed.workspaceId}/mcp-servers`);
    await page
      .getByTestId(`mcp-server-card-${definition.id}`)
      .getByRole("button", { name: "Use in", exact: true })
      .click();
    await page.route(endpoint, async (route) => {
      if (failRead && route.request().method() === "GET")
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      await route.continue();
    });
    const chooser = page.getByTestId("mcp-assignment-chooser");
    await chooser.getByRole("button", { name: "Repository", exact: true }).click();
    await expect(chooser.getByRole("alert")).toContainText("The server remains saved");
    failRead = false;
    await chooser.getByRole("button", { name: "Retry", exact: true }).click();
    await chooser.getByRole("button", { name: "E2E Repo", exact: true }).click();
    const updated = await api.updateMCPServer(seed.workspaceId, definition.id, {
      enabled: false,
      expected_revision: revision,
    });
    revision = updated.revision;
    await chooser.getByRole("button", { name: "Open MCP settings", exact: true }).click();
    await expect(chooser.getByRole("alert")).toContainText("no longer available");
    expect(
      (await api.listMCPServers(seed.workspaceId)).filter((item) => item.id === definition.id),
    ).toHaveLength(1);
    expect(
      (await api.getMCPSelections("repository", seed.repositoryId, seed.workspaceId))
        .definition_ids,
    ).not.toContain(definition.id);
    await page.keyboard.press("Escape");
    await page.reload();
    const card = page.getByTestId(`mcp-server-card-${definition.id}`);
    await expect(card.getByRole("button", { name: "Use in", exact: true })).toBeDisabled();
    await expect(card).toContainText("Enable this server");
  } finally {
    await page.unroute(endpoint);
    await api.deleteMCPServer(seed.workspaceId, definition.id, revision);
  }
}
