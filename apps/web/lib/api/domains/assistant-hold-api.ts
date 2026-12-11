import { fetchJson } from "../client";
import type { AssistantHold } from "@/lib/types/assistant-hold";

function holdsPath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/holds`;
}

/** Lists the workspace's assistant actions still waiting for confirmation. */
export async function listOpenAssistantHolds(workspaceId: string): Promise<AssistantHold[]> {
  const response = await fetchJson<{ holds: AssistantHold[] | null }>(
    `${holdsPath(workspaceId)}?status=held`,
  );
  return response.holds ?? [];
}

/** Confirms (runs) or cancels a held action. Both are idempotent server-side. */
export async function resolveAssistantHold(
  workspaceId: string,
  holdId: string,
  decision: "confirm" | "cancel",
): Promise<AssistantHold> {
  const response = await fetchJson<{ hold: AssistantHold }>(
    `${holdsPath(workspaceId)}/${encodeURIComponent(holdId)}/${decision}`,
    { init: { method: "POST" } },
  );
  return response.hold;
}
