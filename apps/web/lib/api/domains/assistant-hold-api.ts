import { fetchJson } from "../client";
import type { AssistantHold } from "@/lib/types/assistant-hold";

function holdsPath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/holds`;
}

async function listAssistantHolds(workspaceId: string, status: string): Promise<AssistantHold[]> {
  const response = await fetchJson<{ holds: AssistantHold[] | null }>(
    `${holdsPath(workspaceId)}?status=${status}`,
  );
  return response.holds ?? [];
}

/** Lists the workspace's assistant actions still waiting for confirmation. */
export function listOpenAssistantHolds(workspaceId: string): Promise<AssistantHold[]> {
  return listAssistantHolds(workspaceId, "held");
}

/** Lists the irreversible assistant actions the user confirmed. */
export function listConfirmedAssistantHolds(workspaceId: string): Promise<AssistantHold[]> {
  return listAssistantHolds(workspaceId, "confirmed");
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
