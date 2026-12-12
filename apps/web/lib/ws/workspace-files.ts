import type { WebSocketClient } from "./client";
import type {
  FileContentResponse,
  FileSearchResponse,
  WorkspaceContentSearchResponse,
  WorkspaceRootFilesResponse,
} from "@/lib/types/backend";

/**
 * Request file content from the backend.
 * `repo` is the multi-repo subpath (e.g. "kandev"); omit for single-repo
 * workspaces. When set, `path` is interpreted relative to that repo.
 */
export async function requestFileContent(
  client: WebSocketClient,
  sessionId: string,
  path: string,
  repo?: string,
): Promise<FileContentResponse & { is_binary: boolean }> {
  const response = await client.request<FileContentResponse>("workspace.file.get", {
    session_id: sessionId,
    path,
    ...(repo ? { repo } : {}),
  });
  return normalizeFileContentResponse(response);
}

/**
 * Request file content at a specific git ref (branch, commit, HEAD, etc.)
 * Used for diff expansion to fetch old/base version of a file.
 * `repo` scopes to a per-repo subdirectory for multi-repo workspaces.
 */
export async function requestFileContentAtRef(
  client: WebSocketClient,
  sessionId: string,
  path: string,
  ref: string,
  repo?: string,
): Promise<FileContentResponse & { is_binary: boolean }> {
  const response = await client.request<FileContentResponse>("workspace.file.get_at_ref", {
    session_id: sessionId,
    path,
    ref,
    ...(repo ? { repo } : {}),
  });
  return normalizeFileContentResponse(response);
}

function normalizeFileContentResponse(
  response: FileContentResponse,
): FileContentResponse & { is_binary: boolean } {
  return { ...response, is_binary: response.is_binary === true };
}

/**
 * Search for files in the workspace matching a query
 */
export async function searchWorkspaceFiles(
  client: WebSocketClient,
  sessionId: string,
  query: string,
  limit: number = 20,
  signal?: AbortSignal,
): Promise<FileSearchResponse> {
  const payload = { session_id: sessionId, query, limit };
  return signal
    ? client.request<FileSearchResponse>("workspace.files.search", payload, undefined, signal)
    : client.request<FileSearchResponse>("workspace.files.search", payload);
}

/** Search text content across every repository in the active task workspace. */
export async function searchWorkspaceContent(
  client: WebSocketClient,
  sessionId: string,
  query: string,
  limitPerRepo: number = 50,
): Promise<WorkspaceContentSearchResponse> {
  return client.request<WorkspaceContentSearchResponse>("workspace.content.search", {
    session_id: sessionId,
    query,
    limit_per_repo: limitPerRepo,
  });
}

/** List files at the task workspace root that sit outside repository checkouts. */
export async function listWorkspaceRootFiles(
  client: WebSocketClient,
  sessionId: string,
): Promise<WorkspaceRootFilesResponse> {
  return client.request<WorkspaceRootFilesResponse>("workspace.root_files.list", {
    session_id: sessionId,
  });
}

/**
 * File update response from backend
 */
export type FileUpdateResponse = {
  path: string;
  success: boolean;
  new_hash?: string;
  resolution?: "applied" | "overwritten";
  error?: string;
};

/**
 * File create response from backend
 */
export type FileCreateResponse = {
  path: string;
  success: boolean;
  error?: string;
};

/**
 * Create a new file in the workspace. `repo` scopes the create to a per-repo
 * subdirectory for multi-repo task workspaces; omit for single-repo.
 */
export async function createFile(
  client: WebSocketClient,
  sessionId: string,
  path: string,
  repo?: string,
): Promise<FileCreateResponse> {
  return client.request<FileCreateResponse>("workspace.file.create", {
    session_id: sessionId,
    path,
    ...(repo ? { repo } : {}),
  });
}

/**
 * File delete response from backend
 */
export type FileDeleteResponse = {
  path: string;
  success: boolean;
  error?: string;
};

/**
 * Delete a file from the workspace. `repo` scopes the delete to a per-repo
 * subdirectory for multi-repo task workspaces; omit for single-repo.
 */
export async function deleteFile(
  client: WebSocketClient,
  sessionId: string,
  path: string,
  repo?: string,
): Promise<FileDeleteResponse> {
  return client.request<FileDeleteResponse>("workspace.file.delete", {
    session_id: sessionId,
    path,
    ...(repo ? { repo } : {}),
  });
}

/**
 * File rename response from backend
 */
export type FileRenameResponse = {
  old_path: string;
  new_path: string;
  success: boolean;
  error?: string;
};
