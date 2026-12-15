import { fetchJson } from "../client";

export async function readAttentionIds(workspaceId: string, signal: AbortSignal) {
  const result = await fetchJson<{ task_ids: string[] }>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/tasks/attention`,
    { init: { signal } },
  );
  return result.task_ids;
}
