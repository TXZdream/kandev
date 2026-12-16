import { expect, type BrowserContext } from "@playwright/test";
import { sendFromToday, sendFromBoard } from "../today/conversation-helpers";
import { SessionPage } from "../../pages/session-page";
import { mockTurnGate } from "../../helpers/mock-turn-gate";
import { adoptionWS } from "../../helpers/workspace-adoption";
import path from "node:path";
import { backendFixture as test } from "../../fixtures/backend";
import { createdId, sharedHistory } from "./shared-history-setup";

test.afterEach(async ({ backend }) => {
  await backend.restart();
});

for (const entry of ["Task Thread", "Follow-up", "Queued", "Today", "Board", "Configuration"]) {
  test(`${entry} uses the collaborator's permissions and private settings`, async ({
    backend,
    browser,
    page,
  }) => {
    test.setTimeout(90_000);
    await backend.restart({
      KANDEV_FEATURES_AUTH: "true",
      KANDEV_DATABASE_PATH: path.join(backend.tmpDir, `actor-${entry}.db`),
    });
    const owner = page.context();
    const base = backend.baseUrl;
    const api = `${base}/api/v1`;
    const member = await browser.newContext({ baseURL: backend.frontendUrl });
    try {
      const { workspace, workflow, memberId } = await sharedHistory(
        owner,
        member,
        base,
        "collaborator",
      );
      const agentList = await owner.request.get(`${api}/agents`);
      const { agents } = (await agentList.json()) as {
        agents: { name: string; profiles: { id: string; cli_passthrough: boolean }[] }[];
      };
      const profile = agents
        .find((agent) => agent.name === "mock-agent")
        ?.profiles.find((p) => !p.cli_passthrough);
      expect(profile).toBeDefined();
      const font = async (account: BrowserContext) => {
        const response = await account.request.get(`${api}/user/settings`);
        expect(response.ok()).toBe(true);
        return (await response.json()).settings.terminal_font_family ?? "";
      };
      const original = await font(owner);
      const previous = await font(member);
      const target = { resource_type: "workflow", workspace_id: workspace, resource_id: workflow };
      const prompt = [
        `e2e:mcp:kandev-configuration:update_settings_kandev(${JSON.stringify({ target, changes: { name: "Edited workflow" } })})`,
        'e2e:mcp:kandev-configuration:update_settings_kandev({"target":{"resource_type":"user_settings"},"changes":{"terminal_font_family":"collaborator-font"}})',
        'e2e:message("Assistant edits finished")',
      ].join("\n");
      const active = await member.request.patch(`${api}/user/settings`, {
        data: { workspace_id: workspace, workflow_filter_id: workflow },
      });
      expect(active.ok(), await active.text()).toBeTruthy();
      const memberPage = await member.newPage();
      await memberPage.addInitScript(() =>
        localStorage.setItem("kandev.onboarding.completed", "true"),
      );
      if (entry === "Today") await sendFromToday(memberPage, prompt);
      else if (entry === "Board") await sendFromBoard(memberPage, prompt);
      else if (entry === "Configuration") {
        const chat = await member.request.post(`${api}/workspaces/${workspace}/config-chat`, {
          data: { agent_profile_id: profile!.id, prompt },
        });
        expect(chat.ok(), await chat.text()).toBeTruthy();
        await memberPage.goto(`/t/${(await chat.json()).task_id}`);
      } else {
        const steps = await owner.request.get(`${api}/workflows/${workflow}/workflow/steps`);
        const start = (await steps.json()).steps.find(
          (s: { is_start_step: boolean }) => s.is_start_step,
        );
        const gate = entry === "Queued" ? mockTurnGate(backend.tmpDir, "Owner finished") : null;
        const follow = entry === "Follow-up" || !!gate;
        const launched = await (follow ? owner : member).request.post(`${api}/tasks`, {
          data: {
            workspace_id: workspace,
            workflow_id: workflow,
            workflow_step_id: start.id,
            agent_profile_id: profile!.id,
            start_agent: true,
            title: "Collaborator settings",
            description: gate?.prompt ?? (follow ? "/e2e:simple-message" : prompt),
          },
        });
        const task = await createdId(launched);
        await memberPage.goto(`/t/${task}`);
        if (gate) {
          try {
            await expect(
              memberPage
                .getByTestId("agent-message-highlight")
                .filter({ hasText: "Queue blocking turn started" })
                .last(),
            ).toBeVisible({ timeout: 30000 });
            const listed = await member.request.get(`${api}/tasks/${task}/sessions`);
            const [session] = (await listed.json()).sessions;
            await adoptionWS(memberPage, base, "message.queue.add", {
              task_id: task,
              session_id: session.id,
              session_incarnation_id: session.queue_incarnation_id,
              content: prompt,
            });
          } finally {
            await gate.release();
          }
        } else if (follow) {
          const thread = new SessionPage(memberPage);
          await expect(thread.anyIdleInput()).toBeVisible({ timeout: 30000 });
          await thread.sendMessageViaButton(prompt);
        }
      }
      await expect(
        memberPage
          .getByTestId("agent-message-highlight")
          .filter({ hasText: "Assistant edits finished" })
          .last(),
      ).toBeVisible({ timeout: 30000 });
      const workflows = await owner.request.get(`${api}/workspaces/${workspace}/workflows`);
      expect(
        (await workflows.json()).workflows.find((w: { id: string }) => w.id === workflow).name,
      ).toBe("Delivery");
      expect(await font(owner)).toBe(original);
      expect(await font(member)).toBe("collaborator-font");
      const log = await owner.request.get(`${api}/workspaces/${workspace}/changes`);
      expect(log.ok()).toBe(true);
      const changes = (await log.json()).changes.filter(
        (change: { source: string }) => change.source === "assistant",
      );
      expect(changes).toHaveLength(1);
      expect(changes[0].actor_user_id).toBe(memberId);
      const receipt = memberPage
        .getByTestId("change-receipt")
        .filter({ hasText: "Updated personal preferences" });
      await receipt.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(receipt).toHaveAttribute("data-status", "undone");
      expect(await font(member)).toBe(previous);
    } finally {
      await member.close();
    }
  });
}
