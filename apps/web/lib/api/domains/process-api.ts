import { fetchJson, type ApiRequestOptions } from "../client";
import { getBackendConfig } from "@/lib/config";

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

export async function publishHtmlPreview(
  sessionId: string,
  payload: HtmlPreviewPublishRequest,
  options?: ApiRequestOptions,
) {
  return fetchJson<HtmlPreviewPublishResponse>(
    `/api/v1/task-sessions/${encodeURIComponent(sessionId)}/html-previews`,
    {
      ...options,
      init: { method: "POST", body: JSON.stringify(payload), ...(options?.init ?? {}) },
    },
  );
}

/** Cache buster; the `kandev_` prefix keeps it out of preview page routes. */
const HTML_PREVIEW_VERSION_PARAM = "kandev_preview_version"; // i18n-exempt: URL parameter name

export function buildHtmlPreviewProxyUrl(
  sessionId: string,
  response: HtmlPreviewPublishResponse,
  options?: ApiRequestOptions,
): string {
  const baseUrl = (options?.baseUrl ?? getBackendConfig().apiBaseUrl).replace(/\/+$/, "");
  const rawPath = response.path.startsWith("/") ? response.path : `/${response.path}`;
  const path = rawPath
    .split("/")
    .map((segment) => (segment ? encodeURIComponent(segment) : segment))
    .join("/");
  const url = new URL(
    `${baseUrl}/port-proxy/${encodeURIComponent(sessionId)}/${response.port}${path}`,
  );
  url.searchParams.set(HTML_PREVIEW_VERSION_PARAM, String(response.version));
  return url.toString();
}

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
