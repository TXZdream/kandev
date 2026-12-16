import { expect, type Page } from "@playwright/test";
import type { SeedData } from "../../fixtures/test-base";
import type { ApiClient } from "../../helpers/api-client";
import { openQuickChatSetup, selectAgentIfNeeded } from "../chat/quick-chat-helpers";

export const entries = ["Today", "Board", "Task Thread"] as const;

export async function sendFromToday(testPage: Page, prompt: string) {
  await testPage.goto("/");
  await testPage.getByTestId("today-composer-input").fill(prompt);
  await testPage.getByTestId("today-composer-send").click();
  const panel = testPage.getByTestId("quick-chat-panel");
  await expect(panel.getByTestId("task-description-input")).toHaveValue(prompt);
  await selectAgentIfNeeded(panel, testPage);
  await panel.getByTestId("quick-chat-send").click();
  return panel;
}

export async function sendFromBoard(testPage: Page, prompt: string) {
  const panel = await openQuickChatSetup(testPage);
  await selectAgentIfNeeded(panel, testPage);
  await panel.getByTestId("task-description-input").fill(prompt);
  await panel.getByTestId("quick-chat-send").click();
  return panel;
}

export async function openConversation(
  entry: (typeof entries)[number],
  testPage: Page,
  apiClient: ApiClient,
  seedData: SeedData,
  prompt: string,
) {
  const { workspaceId, workflowId, startStepId, agentProfileId, repositoryId } = seedData;

  if (entry === "Today") return sendFromToday(testPage, prompt);
  if (entry === "Board") return sendFromBoard(testPage, prompt);
  const task = await apiClient.createTaskWithAgent(workspaceId, "Review delivery", agentProfileId, {
    workflow_id: workflowId,
    workflow_step_id: startStepId,
    repository_ids: [repositoryId],
    description: prompt,
  });
  await testPage.goto(`/t/${task.id}`);
  return testPage.getByTestId("task-thread");
}
