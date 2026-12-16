import { test, expect, type SeedData } from "../../fixtures/test-base";
import { waitForAgentMessage, waitForSessionDone } from "../../helpers/session";
import { SessionPage } from "../../pages/session-page";
import type { ApiClient } from "../../helpers/api-client";
import type { Page } from "@playwright/test";
import { getMockAgent } from "../../helpers/agent-fixtures";

/** Each journey retains the real config-mode agentctl MCP transport and API persistence checks. */
type ConfigCall = [server: string, name: string, args: Record<string, unknown>];

function configSessionRunner(apiClient: ApiClient, seedData: SeedData, testPage: Page) {
  let session: { task_id: string; session_id: string } | undefined;
  return async (calls: ConfigCall[], marker: string) => {
    const prompt = [
      ...calls.map(([server, name, args]) => `e2e:mcp:${server}:${name}(${JSON.stringify(args)})`),
      `e2e:message(${JSON.stringify(marker)})`,
    ].join("\n");
    if (!session) {
      session = await apiClient.startConfigChat(
        seedData.workspaceId,
        seedData.agentProfileId,
        prompt,
      );
    } else {
      // A confirmation queues a follow-up turn. Only retry explicit busy rejections.
      const { task_id, session_id } = session;
      await expect
        .poll(
          async () => {
            try {
              await apiClient.addUserMessage(task_id, session_id, prompt);
              return true;
            } catch (error) {
              if (error instanceof Error && error.message.includes("Agent is currently processing"))
                return false;
              throw error;
            }
          },
          { timeout: 30_000 },
        )
        .toBe(true);
    }
    return runAndWait(testPage, apiClient, session.task_id, marker);
  };
}

/** Deletes requested in an attended conversation wait for the user; confirm them as the user would. */
async function confirmAssistantHolds(apiClient: ApiClient, workspaceId: string) {
  const listed = await apiClient.rawRequest(
    "GET",
    `/api/v1/workspaces/${workspaceId}/holds?status=held`,
  );
  const { holds } = (await listed.json()) as { holds: Array<{ id: string }> };
  expect(holds.length).toBeGreaterThan(0);
  for (const hold of holds) {
    const confirmed = await apiClient.rawRequest(
      "POST",
      `/api/v1/workspaces/${workspaceId}/holds/${hold.id}/confirm`,
    );
    expect(confirmed.status).toBe(200);
  }
}

async function runAndWait(testPage: Page, apiClient: ApiClient, taskId: string, marker: string) {
  const { sessions } = await apiClient.listTaskSessions(taskId);
  expect(sessions).toHaveLength(1);
  const sessionId = sessions[0].id;
  await waitForAgentMessage(apiClient, sessionId, marker, 30_000);
  await waitForSessionDone(
    apiClient,
    taskId,
    sessionId,
    `config turn containing ${marker} should complete`,
    30_000,
  );
  if (new URL(testPage.url()).pathname !== `/t/${taskId}`) {
    await testPage.goto(`/t/${taskId}`);
  }
  const page = new SessionPage(testPage);
  await expect(page.activeChat()).toBeVisible({ timeout: 15_000 });
  await expect(page.anyIdleInput()).toBeVisible({ timeout: 15_000 });
  const markerMessage = page
    .activeChat()
    .getByTestId("agent-message-highlight")
    .filter({ hasText: marker })
    .last();
  await expect(markerMessage).toContainText(marker);
  return page;
}

async function expandToolCallGroups(page: SessionPage) {
  const headers = page.chat.getByRole("button", { name: /\d+ tool calls?$/ });
  for (let i = 0; i < (await headers.count()); i++) {
    if ((await headers.nth(i).getAttribute("aria-expanded")) !== "true")
      await headers.nth(i).click();
  }
}

test("workflow CRUD and cross-resource setup preserve every config tool result", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(120_000);
  const runConfig = configSessionRunner(apiClient, seedData, testPage);
  const originalMcp = await apiClient.getAgentProfileMcpConfig(seedData.agentProfileId);
  try {
    await test.step("agent can list workspaces and workflows", async () => {
      const page = await runConfig(
        [
          ["kandev", "list_workspaces_kandev", {}],
          ["kandev", "list_workflows_kandev", { workspace_id: seedData.workspaceId }],
        ],
        "Done listing",
      );
      await expandToolCallGroups(page);
      await expect(page.chat.getByText("Kandev: List Workspaces")).toBeVisible({ timeout: 10_000 });
      await expect(page.chat.getByText("Kandev: List Workflows")).toBeVisible({ timeout: 10_000 });
    });

    // The config session already exists before any deletable workflow is created.
    const minimal = await apiClient.createWorkflow(seedData.workspaceId, "Step CRUD Workflow");
    const fullFields = await apiClient.createWorkflow(seedData.workspaceId, "Full Fields Workflow");
    const renamed = await apiClient.createWorkflow(seedData.workspaceId, "Before Update");
    const deleted = await apiClient.createWorkflow(seedData.workspaceId, "Deletable Workflow");
    const stepWorkflow = await apiClient.createWorkflow(
      seedData.workspaceId,
      "Update Step Workflow",
    );
    const step = await apiClient.createWorkflowStep(stepWorkflow.id, "Draft", 0);
    const multiTool = await apiClient.createWorkflow(seedData.workspaceId, "Multi-Tool Workflow");
    const fullSetup = await apiClient.createWorkflow(seedData.workspaceId, "Full Setup Workflow");
    const { agents } = await apiClient.listAgents();
    const agent = getMockAgent(agents);

    await runConfig(
      [
        [
          "kandev-configuration",
          "create_workflow_step_kandev",
          { workflow_id: minimal.id, name: "QA Review", position: 0 },
        ],
        ["kandev", "list_workflow_steps_kandev", { workflow_id: minimal.id }],
        [
          "kandev-configuration",
          "create_workflow_step_kandev",
          {
            workflow_id: fullFields.id,
            name: "Deploy",
            position: 0,
            color: "#22c55e",
            prompt: "Deploy to production",
            is_start_step: true,
            allow_manual_move: true,
            show_in_command_panel: true,
            events: { on_enter: [{ type: "auto_start_agent" }] },
          },
        ],
        [
          "kandev-configuration",
          "create_workflow_kandev",
          {
            workspace_id: seedData.workspaceId,
            name: "Release checks",
            description: "Created by E2E test",
          },
        ],
        ["kandev-configuration", "delete_workflow_kandev", { workflow_id: deleted.id }],
        [
          "kandev-configuration",
          "update_workflow_step_kandev",
          {
            step_id: step.id,
            name: "In Review",
            color: "#3b82f6",
            allow_manual_move: true,
            show_in_command_panel: true,
            auto_archive_after_hours: 48,
            events: {
              on_enter: [{ type: "enable_plan_mode" }],
              on_turn_complete: [{ type: "move_to_next" }],
            },
          },
        ],
        ["kandev", "list_workspaces_kandev", {}],
        ["kandev", "list_workflows_kandev", { workspace_id: seedData.workspaceId }],
        [
          "kandev-configuration",
          "create_workflow_step_kandev",
          { workflow_id: multiTool.id, name: "Agent Created Step", position: 0 },
        ],
        ["kandev", "list_agents_kandev", {}],
        [
          "kandev-configuration",
          "create_workflow_step_kandev",
          { workflow_id: fullSetup.id, name: "Build", position: 0, color: "#3b82f6" },
        ],
        [
          "kandev-configuration",
          "create_agent_profile_kandev",
          { agent_id: agent.id, name: "CI Profile", model: "mock-fast" },
        ],
        [
          "kandev-configuration",
          "update_mcp_config_kandev",
          {
            profile_id: seedData.agentProfileId,
            enabled: true,
            servers: { "ci-tools": { command: "npx", args: ["-y", "@ci/tools"] } },
          },
        ],
        [
          "kandev-configuration",
          "update_workflow_kandev",
          {
            workflow_id: renamed.id,
            name: "After Update",
            description: "Updated description",
          },
        ],
        [
          "kandev-configuration",
          "update_settings_kandev",
          {
            target: {
              resource_type: "workflow",
              resource_id: renamed.id,
              workspace_id: seedData.workspaceId,
            },
            changes: { prompt: "Check the release notes" },
          },
        ],
      ],
      "Workflow operations complete",
    );

    await test.step("agent can create and list workflow steps", async () => {
      const { steps } = await apiClient.listWorkflowSteps(minimal.id);
      expect(steps.find((s) => s.name === "QA Review")).toBeTruthy();
    });
    await test.step("agent can create a step with all optional fields", async () => {
      const { steps } = await apiClient.listWorkflowSteps(fullFields.id);
      const deploy = steps.find((s) => s.name === "Deploy");
      expect(deploy).toBeTruthy();
      expect(deploy!.color).toBe("#22c55e");
      expect(deploy!.prompt).toBe("Deploy to production");
      expect(deploy!.is_start_step).toBe(true);
      expect(deploy!.allow_manual_move).toBe(true);
      expect(deploy!.show_in_command_panel).toBe(true);
      expect(deploy!.events?.on_enter).toEqual([{ type: "auto_start_agent" }]);
    });
    await test.step("workflow creation waits for its own approval", async () => {
      const create = testPage
        .getByTestId("task-thread-decisions")
        .getByTestId("confirmation-card")
        .filter({ hasText: "Release checks" });
      await expect(create).toHaveAttribute("data-status", "held");
      const before = await apiClient.listWorkflows(seedData.workspaceId);
      expect(before.workflows.some((w) => w.name === "Release checks")).toBe(false);
      await create.getByTestId("hold-confirm").click();
      await expect(create).toHaveCount(0);
      const { workflows } = await apiClient.listWorkflows(seedData.workspaceId);
      expect(
        workflows.find(
          (w) => w.name === "Release checks" && w.description === "Created by E2E test",
        ),
      ).toBeTruthy();
      expect(workflows.some((w) => w.id === deleted.id)).toBe(true);
    });
    await test.step("agent can update a workflow", async () => {
      const { workflows } = await apiClient.listWorkflows(seedData.workspaceId);
      const updated = workflows.find((w) => w.id === renamed.id);
      expect(updated?.name).toBe("After Update");
      expect(updated?.description).toBe("Updated description");
      await testPage.reload();
      const receipt = testPage.getByTestId("change-receipt").filter({ hasText: "Before Update" });
      const promptEdit = testPage
        .getByTestId("change-receipt")
        .filter({ hasText: "Check the release notes" });
      await expect(promptEdit).toBeVisible({ timeout: 15_000 });
      await expect(promptEdit).toContainText("Updated workflow");
      await expect(receipt).toContainText("Before Update");
      await expect(receipt).toContainText("After Update");
      await expect(receipt).toContainText("Updated description");
      await receipt.getByRole("button", { name: "Undo", exact: true }).click();
      const undone = testPage
        .locator('[data-testid="change-receipt"][data-status="undone"]')
        .filter({ hasText: "Updated workflow" });
      await expect(undone).toHaveCount(1);
      const restored = (await apiClient.listWorkflows(seedData.workspaceId)).workflows.find(
        (w) => w.id === renamed.id,
      );
      expect(restored?.name).toBe("Before Update");
      expect(restored?.description ?? "").toBe("");
      expect(restored).toMatchObject({ prompt: "Check the release notes" });
      await promptEdit.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(undone).toHaveCount(2);
      const finalWorkflow = (await apiClient.listWorkflows(seedData.workspaceId)).workflows.find(
        (w) => w.id === renamed.id,
      );
      expect(finalWorkflow?.prompt ?? "").toBe("");
    });
    await test.step("agent can delete a workflow", async () => {
      await confirmAssistantHolds(apiClient, seedData.workspaceId);
      const { workflows } = await apiClient.listWorkflows(seedData.workspaceId);
      expect(workflows.find((w) => w.id === deleted.id)).toBeUndefined();
    });
    await test.step("agent can update a workflow step", async () => {
      const { steps } = await apiClient.listWorkflowSteps(stepWorkflow.id);
      const updated = steps.find((s) => s.id === step.id);
      expect(updated?.name).toBe("In Review");
      expect(updated?.color).toBe("#3b82f6");
      expect(updated?.allow_manual_move).toBe(true);
      expect(updated?.show_in_command_panel).toBe(true);
      expect(updated?.auto_archive_after_hours).toBe(48);
      expect(updated?.events?.on_enter).toEqual([{ type: "enable_plan_mode" }]);
      expect(updated?.events?.on_turn_complete).toEqual([{ type: "move_to_next" }]);
    });
    await test.step("agent executes multiple config tools in sequence", async () => {
      const { steps } = await apiClient.listWorkflowSteps(multiTool.id);
      expect(steps.find((s) => s.name === "Agent Created Step")).toBeTruthy();
    });
    await test.step("agent performs workflow setup with a step, profile, and MCP config", async () => {
      const { steps } = await apiClient.listWorkflowSteps(fullSetup.id);
      expect(steps).toHaveLength(1);
      expect(steps).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: "Build", position: 0, color: "#3b82f6" }),
        ]),
      );
      const { agents: updatedAgents } = await apiClient.listAgents();
      const updatedAgent = updatedAgents.find((a) => a.id === agent.id);
      expect((updatedAgent?.profiles ?? []).find((p) => p.name === "CI Profile")).toBeTruthy();
      const config = await apiClient.getAgentProfileMcpConfig(seedData.agentProfileId);
      expect(config.enabled).toBe(true);
      expect(config.servers).toHaveProperty("ci-tools");
    });
  } finally {
    await apiClient.updateAgentProfileMcpConfig(seedData.agentProfileId, originalMcp);
  }
});

test("agent and profile lifecycle preserves model, name and MCP configuration", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(120_000);
  const runConfig = configSessionRunner(apiClient, seedData, testPage);
  const originalProfile = await apiClient.getAgentProfile(seedData.agentProfileId);
  const originalMcp = await apiClient.getAgentProfileMcpConfig(seedData.agentProfileId);
  const { agents } = await apiClient.listAgents();
  const mockAgent = getMockAgent(agents);
  const firstAgent = agents.find((agent) => agent.id !== mockAgent.id && agent.name !== "dynamic");
  if (!firstAgent) throw new Error("A second agent is required to test the MCP switch");
  const initialProfileCount = (mockAgent.profiles ?? []).length;
  try {
    const page = await runConfig(
      [
        ["kandev", "list_agents_kandev", {}],
        ["kandev-configuration", "list_agent_profiles_kandev", { agent_id: firstAgent.id }],
        [
          "kandev-configuration",
          "update_agent_kandev",
          { agent_id: firstAgent.id, supports_mcp: !firstAgent.supports_mcp },
        ],
        [
          "kandev-configuration",
          "create_agent_profile_kandev",
          {
            agent_id: mockAgent.id,
            name: "E2E Created Profile",
            model: "mock-fast",
            auto_approve: false,
          },
        ],
        [
          "kandev-configuration",
          "update_settings_kandev",
          {
            target: { resource_type: "agent_profile", resource_id: seedData.agentProfileId },
            changes: { name: "Renamed Profile" },
          },
        ],
        [
          "kandev-configuration",
          "update_agent_profile_kandev",
          { profile_id: seedData.agentProfileId, model: "claude-sonnet-4-5-20250514" },
        ],
        ["kandev-configuration", "get_mcp_config_kandev", { profile_id: seedData.agentProfileId }],
        [
          "kandev-configuration",
          "update_mcp_config_kandev",
          {
            profile_id: seedData.agentProfileId,
            enabled: true,
            servers: { "test-server": { command: "node", args: ["server.js"] } },
          },
        ],
      ],
      "Profile operations complete",
    );
    await expandToolCallGroups(page);
    await test.step("agent can list agents and profiles", async () => {
      await expect(page.chat.getByText("Kandev: List Agents")).toBeVisible({ timeout: 10_000 });
      await expect(page.chat.getByText("Kandev: List Agent Profiles")).toBeVisible({
        timeout: 10_000,
      });
    });
    await test.step("new profile waits for confirmation and an agent switch can be undone independently", async () => {
      const readAgent = async (id: string) =>
        (await apiClient.listAgents()).agents.find((a) => a.id === id);
      expect((await readAgent(firstAgent.id))?.supports_mcp).toBe(!firstAgent.supports_mcp);
      const create = testPage
        .getByTestId("task-thread-decisions")
        .getByTestId("confirmation-card")
        .filter({ hasText: "E2E Created Profile" });
      await expect(create).toContainText("Create profile");
      await expect(create).toContainText(mockAgent.name);
      expect((await readAgent(mockAgent.id))?.profiles).toHaveLength(initialProfileCount);
      await create.getByTestId("hold-confirm").click();
      await expect(create).toHaveCount(0);
      expect((await readAgent(mockAgent.id))?.profiles).toHaveLength(initialProfileCount + 1);
      const receipt = testPage.getByTestId("change-receipt").filter({ hasText: "MCP support for" });
      await receipt.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(receipt).toHaveAttribute("data-status", "undone");
      expect((await readAgent(firstAgent.id))?.supports_mcp).toBe(firstAgent.supports_mcp);
    });
    await test.step("agent can update an agent profile name", async () => {
      const { agents: updated } = await apiClient.listAgents();
      const profile = updated
        .flatMap((a) => a.profiles ?? [])
        .find((p) => p.id === seedData.agentProfileId);
      expect(profile?.name).toBe("Renamed Profile");
    });
    await test.step("agent can update agent profile model via MCP", async () => {
      const profile = await apiClient.getAgentProfile(seedData.agentProfileId);
      expect(profile.model).toBe("claude-sonnet-4-5-20250514");
    });
    await test.step("agent can get and update MCP config", async () => {
      await expect(page.chat.getByText("Kandev: Get MCP Config")).toBeVisible({ timeout: 10_000 });
      await expect(page.chat.getByText("Kandev: Update MCP Config")).toBeVisible({
        timeout: 10_000,
      });
      const before = await apiClient.getAgentProfileMcpConfig(seedData.agentProfileId);
      expect(before.servers).not.toHaveProperty("test-server");
      const card = testPage
        .getByTestId("task-thread-decisions")
        .getByTestId("confirmation-card")
        .filter({ hasText: "test-server" });
      await expect(card).toContainText("Replace MCP servers");
      await expect(card).not.toContainText("server.js");
      await card.getByTestId("hold-confirm").click();
      await expect(card).toHaveCount(0);
      const config = await apiClient.getAgentProfileMcpConfig(seedData.agentProfileId);
      expect(config.enabled).toBe(true);
      expect(config.servers).toHaveProperty("test-server");
    });
    await test.step("both profile tools leave independent receipts after reload", async () => {
      await testPage.reload();
      const receipts = testPage
        .getByTestId("change-receipt")
        .filter({ hasText: "Updated agent profile" });
      const model = receipts.filter({ hasText: "claude-sonnet-4-5-20250514" });
      const rename = receipts.filter({ hasText: "Profile name" });
      await expect(receipts).toHaveCount(2);
      await expect(rename).toContainText(originalProfile.name);
      await model.getByRole("button", { name: "Undo", exact: true }).click();
      await expect
        .poll(async () => (await apiClient.getAgentProfile(seedData.agentProfileId)).model)
        .toBe(originalProfile.model);
      expect((await apiClient.getAgentProfile(seedData.agentProfileId)).name).toBe(
        "Renamed Profile",
      );
      await rename.getByRole("button", { name: "Undo", exact: true }).click();
      await expect
        .poll(async () => (await apiClient.getAgentProfile(seedData.agentProfileId)).name)
        .toBe(originalProfile.name);
    });
    // Restore runtime inputs before the next prompt starts another real turn.
    await apiClient.updateAgentProfileMcpConfig(seedData.agentProfileId, originalMcp);
    await test.step("a standalone MCP switch can be undone without replacing the servers", async () => {
      await runConfig(
        [
          [
            "kandev-configuration",
            "update_settings_kandev",
            {
              target: { resource_type: "agent_profile_mcp", resource_id: seedData.agentProfileId },
              changes: { enabled: !originalMcp.enabled },
            },
          ],
        ],
        "MCP switch changed",
      );
      await testPage.reload();
      const receipt = testPage
        .getByTestId("change-receipt")
        .filter({ hasText: originalMcp.enabled ? "Disabled MCP for" : "Enabled MCP for" });
      await expect(receipt).toBeVisible();
      await receipt.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(receipt).toHaveAttribute("data-status", "undone");
      const restored = await apiClient.getAgentProfileMcpConfig(seedData.agentProfileId);
      expect(restored.enabled).toBe(originalMcp.enabled);
      expect(restored.servers).toEqual(originalMcp.servers);
    });
    await test.step("agent can create and delete an agent profile", async () => {
      const getProfiles = async () => {
        const { agents: current } = await apiClient.listAgents();
        return current.find((a) => a.id === mockAgent.id)?.profiles ?? [];
      };
      const getCreatedProfiles = async () =>
        (await getProfiles()).filter((p) => p.name === "E2E Created Profile");
      await expect
        .poll(async () => (await getCreatedProfiles()).length, { timeout: 10_000 })
        .toBe(1);
      const newProfiles = await getCreatedProfiles();
      expect(newProfiles.length).toBe(1);
      expect(newProfiles[0].model).toBe("mock-fast");
      const newProfileId = newProfiles[0].id;
      await runConfig(
        [
          [
            "kandev-configuration",
            "update_settings_kandev",
            {
              target: { resource_type: "agent_profile", resource_id: newProfileId },
              changes: {
                name: "E2E Mixed Profile",
                command_prefix: "private-launcher",
                "agent_profile.mcp_selection_mode": "selected",
                "agent_profile.mcp_selected_servers": ["private-server"],
              },
            },
          ],
        ],
        "Profile edit requested",
      );
      const card = testPage
        .getByTestId("task-thread-decisions")
        .getByTestId("confirmation-card")
        .filter({ hasText: "E2E Created Profile" });
      await expect(card).toContainText("Edit profile");
      await expect(card).toContainText("Profile name");
      await expect(card).toContainText("Command prefix");
      await expect(card).not.toContainText("private-launcher");
      await expect(card).not.toContainText("private-server");
      expect((await apiClient.getAgentProfile(newProfileId)).name).toBe("E2E Created Profile");
      await card.getByTestId("hold-confirm").click();
      await expect(card).toHaveCount(0);
      expect(await apiClient.getAgentProfile(newProfileId)).toMatchObject({
        name: "E2E Mixed Profile",
        commandPrefix: "private-launcher",
        mcpSelectionMode: "selected",
        mcpSelectedServers: ["private-server"],
      });
      await expect(
        testPage.getByTestId("change-receipt").filter({ hasText: "E2E Mixed Profile" }),
      ).toHaveCount(0);
      await runConfig(
        [["kandev-configuration", "delete_agent_profile_kandev", { profile_id: newProfileId }]],
        "Profile deleted",
      );
      await confirmAssistantHolds(apiClient, seedData.workspaceId);
      await expect
        .poll(async () => (await getProfiles()).some((p) => p.id === newProfileId), {
          timeout: 10_000,
        })
        .toBe(false);
      expect(await getProfiles()).toHaveLength(initialProfileCount);
    });
    await test.step("a private MCP path can be cancelled without modifying the agent", async () => {
      const path = "private-test-path/mcp.json";
      await runConfig(
        [
          [
            "kandev-configuration",
            "update_settings_kandev",
            {
              target: { resource_type: "agent", resource_id: firstAgent.id },
              changes: { mcp_config_path: path },
            },
          ],
        ],
        "Agent update requested",
      );
      const card = testPage
        .getByTestId("task-thread-decisions")
        .getByTestId("confirmation-card")
        .filter({ hasText: "Set agent MCP configuration path" });
      await expect(card).toContainText(firstAgent.name);
      await expect(card).not.toContainText(path);
      await card.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(card).toHaveCount(0);
      const current = (await apiClient.listAgents()).agents.find((a) => a.id === firstAgent.id);
      expect(current?.mcp_config_path).toBe(firstAgent.mcp_config_path);
    });
  } finally {
    await apiClient.updateAgentProfile(seedData.agentProfileId, {
      name: originalProfile.name,
      model: originalProfile.model,
    });
    await apiClient.updateAgentProfileMcpConfig(seedData.agentProfileId, originalMcp);
  }
});

test("task listing, movement, archive and deletion use config-mode MCP", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  const runConfig = configSessionRunner(apiClient, seedData, testPage);
  const targetStep = seedData.steps.find((s) => s.id !== seedData.startStepId);
  expect(targetStep).toBeTruthy();
  const taskOptions = { workflow_id: seedData.workflowId, workflow_step_id: seedData.startStepId };
  const listed = await apiClient.createTask(seedData.workspaceId, "Listable Task", {
    ...taskOptions,
    repositories: [{ repository_id: seedData.repositoryId, base_branch: "main" }],
  });
  const readAttachment = async () => (await apiClient.getTask(listed.id)).repositories?.[0];
  const attachment = await readAttachment();
  if (!attachment) throw new Error("Missing task repository");
  const moved = await apiClient.createTask(seedData.workspaceId, "Movable Task", taskOptions);
  const archived = await apiClient.createTask(seedData.workspaceId, "Archivable Task", taskOptions);
  const deleted = await apiClient.createTask(seedData.workspaceId, "Deletable Task", taskOptions);
  const page = await runConfig(
    [
      ["kandev", "list_tasks_kandev", { workflow_id: seedData.workflowId }],
      [
        "kandev",
        "move_task_kandev",
        { task_id: moved.id, workflow_id: seedData.workflowId, workflow_step_id: targetStep!.id },
      ],
      [
        "kandev",
        "update_repository_base_branch_kandev",
        {
          task_id: listed.id,
          task_repository_id: attachment.id,
          base_branch: "release/comparison",
        },
      ],
      ["kandev", "archive_task_kandev", { task_id: archived.id }],
      ["kandev", "delete_task_kandev", { task_id: deleted.id }],
    ],
    "Task operations complete",
  );
  await test.step("agent can list tasks in a workflow", async () => {
    await expandToolCallGroups(page);
    await expect(page.chat.getByText("Kandev: List Tasks").first()).toBeVisible({
      timeout: 10_000,
    });
  });
  await test.step("agent can move a task to a different step", async () => {
    const { tasks } = await apiClient.listTasks(seedData.workspaceId);
    expect(tasks.find((t) => t.id === moved.id)?.workflow_step_id).toBe(targetStep!.id);
    const receipt = testPage.getByTestId("change-receipt").filter({ hasText: "Movable Task" });
    await expect(receipt).toContainText(targetStep!.name);
    await receipt.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(receipt).toHaveAttribute("data-status", "undone");
    const restored = await apiClient.listTasks(seedData.workspaceId);
    expect(restored.tasks.find((task) => task.id === moved.id)?.workflow_step_id).toBe(
      seedData.startStepId,
    );
  });
  await test.step("undo the exact repository base from the conversation", async () => {
    expect((await readAttachment())?.base_branch).toBe("release/comparison");
    await testPage.reload();
    const receipt = testPage
      .getByTestId("change-receipt")
      .filter({ hasText: "release/comparison" });
    await expect(receipt).toContainText("main");
    await receipt.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(receipt).toHaveAttribute("data-status", "undone");
    expect(await readAttachment()).toMatchObject({ id: attachment.id, base_branch: "main" });
  });
  await test.step("archive waits for confirmation and explains workspace cleanup", async () => {
    const exists = async () =>
      (await apiClient.listTasks(seedData.workspaceId)).tasks.some(
        (task) => task.id === archived.id,
      );
    const archive = testPage
      .getByTestId("task-thread-decisions")
      .getByTestId("confirmation-card")
      .filter({ hasText: "Archivable Task" });
    await expect(archive).toContainText("Archive task");
    await expect(archive).toContainText("may remove a managed workspace");
    expect(await exists()).toBe(true);
    await archive.getByTestId("hold-confirm").click();
    await expect(archive).toHaveCount(0);
    await expect.poll(exists).toBe(false);
  });
  await test.step("task deletion waits for confirmation in Today", async () => {
    await testPage.reload();
    const pinned = testPage.getByTestId("task-thread-decisions").getByTestId("confirmation-card");
    await expect(pinned).toHaveAttribute("data-status", "held");
    await expect(pinned).toContainText("Delete task");
    await expect(pinned).toContainText("Deletable Task");
    await expect(pinned).toContainText("Remove the task worktree if clean");
    const todayBadge = testPage.getByTestId("sidebar-today");
    await expect(todayBadge).toContainText("1");
    await testPage.goto("/");
    const card = testPage
      .getByTestId("today-inbox")
      .getByTestId("confirmation-card")
      .filter({ hasText: "Delete task" });
    await expect(card).toContainText("Deletable Task");
    await expect(card).toContainText("Remove the task worktree if clean");
    await expect(card).toHaveAttribute("data-status", "held");
    await expect(todayBadge).toContainText("1");
    const before = await apiClient.listTasks(seedData.workspaceId);
    expect(before.tasks.some((task) => task.id === deleted.id)).toBe(true);
    const confirmed = testPage.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().includes(`/workspaces/${seedData.workspaceId}/holds/`) &&
        response.url().endsWith("/confirm"),
    );
    await card.getByTestId("hold-confirm").click();
    expect((await confirmed).status()).toBe(200);
    await expect(card).toHaveCount(0);
    await expect(todayBadge).not.toContainText("1");
    const { tasks } = await apiClient.listTasks(seedData.workspaceId);
    expect(tasks.find((t) => t.id === deleted.id)).toBeUndefined();
  });
});

test("executor listing and profile lifecycle use config-mode MCP", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  const runConfig = configSessionRunner(apiClient, seedData, testPage);
  const { executors } = await apiClient.listExecutors();
  const executor = executors.find((e) => e.type === "local")!;
  const page = await runConfig(
    [
      ["kandev", "list_executors_kandev", {}],
      [
        "kandev-configuration",
        "create_executor_profile_kandev",
        { executor_id: executor.id, name: "E2E Profile" },
      ],
    ],
    "Executor profile creation requested",
  );
  await test.step("agent can list executors", async () => {
    await expandToolCallGroups(page);
    const listing = page.chat
      .locator(".group\\/expandable")
      .filter({ hasText: "Kandev: List Executors" });
    await expect(listing).toHaveCount(1);
    await listing.getByText("Kandev: List Executors", { exact: true }).click();
    await expect(listing.locator("pre")).toContainText(executor.id);
  });
  await test.step("creation waits for confirmation and shows the executor and profile", async () => {
    const before = await apiClient.listExecutors();
    expect(
      before.executors
        .find((e) => e.id === executor.id)
        ?.profiles?.some((p) => p.name === "E2E Profile"),
    ).toBeFalsy();
    await testPage.goto("/");
    const card = testPage.getByTestId("confirmation-card").filter({ hasText: "E2E Profile" });
    await expect(card).toContainText("Create executor profile");
    await expect(card).toContainText(executor.name);
    await card.getByTestId("hold-confirm").click();
    await expect(card).toHaveCount(0);
  });
  await test.step("generic settings wait for approval before renaming a profile", async () => {
    const { executors: afterCreate } = await apiClient.listExecutors();
    const profile = afterCreate
      .find((e) => e.id === executor.id)
      ?.profiles?.find((p) => p.name === "E2E Profile");
    expect(profile).toBeTruthy();
    await runConfig(
      [
        [
          "kandev-configuration",
          "update_settings_kandev",
          {
            target: { resource_type: "executor_profile", resource_id: profile!.id },
            changes: { name: "Updated E2E Profile" },
          },
        ],
      ],
      "Profile rename requested",
    );
    const profileName = async () =>
      (await apiClient.listExecutors()).executors
        .find((e) => e.id === executor.id)
        ?.profiles?.find((p) => p.id === profile!.id)?.name;
    expect(await profileName()).toBe("E2E Profile");
    await testPage.goto("/");
    const card = testPage
      .getByTestId("confirmation-card")
      .filter({ hasText: "Updated E2E Profile" });
    await expect(card).toContainText("Update executor profile");
    await card.getByTestId("hold-confirm").click();
    await expect.poll(profileName).toBe("Updated E2E Profile");
    await runConfig(
      [["kandev-configuration", "delete_executor_profile_kandev", { profile_id: profile!.id }]],
      "Executor profile deleted",
    );
    await confirmAssistantHolds(apiClient, seedData.workspaceId);
    const { executors: afterDelete } = await apiClient.listExecutors();
    const execAfter = afterDelete.find((e) => e.id === executor.id);
    expect(execAfter?.profiles?.find((p) => p.id === profile!.id)).toBeUndefined();
  });
});

test("workspace default changes from generic settings can be undone from their conversation", async ({
  testPage,
  apiClient,
  seedData,
}) => {
  test.setTimeout(90_000);
  const readWorkspace = async () => {
    const { workspaces } = await apiClient.listWorkspaces();
    const workspace = workspaces.find((item) => item.id === seedData.workspaceId);
    if (!workspace) throw new Error("Missing workspace");
    return workspace;
  };
  const readDefault = async () => (await readWorkspace()).default_agent_profile_id ?? "";
  const original = await readDefault();
  const updated = original === seedData.agentProfileId ? "" : seedData.agentProfileId;
  const runConfig = configSessionRunner(apiClient, seedData, testPage);
  await runConfig(
    [
      [
        "kandev-configuration",
        "update_settings_kandev",
        {
          target: { resource_type: "workspace", resource_id: seedData.workspaceId },
          changes: { default_agent_profile_id: updated },
        },
      ],
    ],
    "Workspace default requested",
  );
  expect(await readDefault()).toBe(updated);
  await testPage.reload();
  const receipt = testPage.getByTestId("change-receipt").filter({ hasText: "Default agent for" });
  await receipt.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(receipt).toHaveAttribute("data-status", "undone");
  expect(await readDefault()).toBe(original);

  const settings = async () => {
    const workspace = await readWorkspace();
    return {
      description: workspace.description ?? "",
      default_executor_id: workspace.default_executor_id ?? "",
      default_config_agent_profile_id: workspace.default_config_agent_profile_id ?? "",
    };
  };
  const baseline = await settings();
  const { executors } = await apiClient.listExecutors();
  const executor = executors.find((entry) => entry.type === "worktree");
  if (!executor) throw new Error("Missing worktree executor");
  const changes = {
    description: "Delivery team workspace",
    default_executor_id: baseline.default_executor_id === executor.id ? "" : executor.id,
    default_config_agent_profile_id:
      baseline.default_config_agent_profile_id === seedData.agentProfileId
        ? ""
        : seedData.agentProfileId,
  };
  await runConfig(
    [
      [
        "kandev-configuration",
        "update_settings_kandev",
        {
          target: { resource_type: "workspace", resource_id: seedData.workspaceId },
          changes,
        },
      ],
    ],
    "Mixed workspace settings requested",
  );
  expect(await settings()).toEqual(changes);
  await testPage.reload();
  const mixed = testPage.getByTestId("change-receipt").filter({ hasText: "Updated workspace" });
  await expect(mixed).toContainText(changes.description);
  await expect(mixed).toContainText(executor.name);
  await expect(mixed).toContainText("Default configuration agent");
  await mixed.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(mixed).toHaveAttribute("data-status", "undone");
  expect(await settings()).toEqual(baseline);
});
