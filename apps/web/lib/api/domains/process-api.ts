import { fetchJson, type ApiRequestOptions } from "../client";

export type HtmlPreviewPublishResponse = {
  port: number;
  path: string;
  version: number;
};

export type HtmlPreviewPublishRequest = {
  repo?: string;
  path: string;
  content: string;
};

export async function stopProcess(
  sessionId: string,
  payload: { process_id: string },
  options?: ApiRequestOptions,
) {
  return fetchJson<null>(
    `/api/v1/task-sessions/${sessionId}/processes/${payload.process_id}/stop`,
    {
      ...options,
      init: { method: "POST", ...(options?.init ?? {}) },
    },
  );
}
