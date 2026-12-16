import { ApiError, fetchJson } from "../client";
import type { ChangeHistoryPage } from "@/lib/today-inbox/change-history";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

/** The server orders both sources at database precision. */
export function listChangeHistory(workspaceId: string, before?: string) {
  const query = before ? `?before=${encodeURIComponent(before)}` : "";
  return fetchJson<ChangeHistoryPage>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/change-history${query}`,
  );
}

/** Lists the workspace's journaled changes, newest first. */
export async function listWorkspaceChanges(
  workspaceId: string,
  limit = 100,
  sessionId?: string,
): Promise<WorkspaceChange[]> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (sessionId) query.set("session_id", sessionId);
  const response = await fetchJson<{ changes: WorkspaceChange[] | null }>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/changes?${query}`,
  );
  return response.changes ?? [];
}

export type UndoWorkspaceChangeResult =
  | { status: "undone"; change: WorkspaceChange }
  | { status: "conflict"; blocking: WorkspaceChange | null }
  | { status: "forbidden" }
  | { status: "already-undone" };

/** Undoes a journaled change. A later change to the same resource is a
 *  conflict, reported with the change that blocks the undo. */
export async function undoWorkspaceChange(
  workspaceId: string,
  changeId: string,
): Promise<UndoWorkspaceChangeResult> {
  try {
    const response = await fetchJson<{ change: WorkspaceChange }>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/changes/${encodeURIComponent(changeId)}/undo`,
      { init: { method: "POST" } },
    );
    return { status: "undone", change: response.change };
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return { status: "forbidden" };
    if (error instanceof ApiError && error.errorCode === "change_conflict") {
      const body = error.body as { blocking_change?: WorkspaceChange | null };
      return { status: "conflict", blocking: body.blocking_change ?? null };
    }
    if (error instanceof ApiError && error.errorCode === "change_already_undone") {
      return { status: "already-undone" };
    }
    throw error;
  }
}

/** Sets the workspace's default agent; the response carries the journaled change. */
export async function updateWorkspaceDefaultAgent(
  workspaceId: string,
  agentProfileId: string,
): Promise<WorkspaceChange | undefined> {
  const response = await fetchJson<{ change?: WorkspaceChange }>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}`,
    {
      init: { method: "PATCH", body: JSON.stringify({ default_agent_profile_id: agentProfileId }) },
    },
  );
  return response.change;
}
