import { ApiError, fetchJson } from "../client";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

export type UndoWorkspaceChangeResult =
  | { status: "undone"; change: WorkspaceChange }
  | { status: "conflict"; blocking: WorkspaceChange | null }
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
