import { linkToTask, linkToThreads } from "./links";
import { findMostRecentTaskForWorkspace, type RecentTaskEntry } from "./recent-tasks";
import type { StartupPage } from "./types/http-user-settings";

/**
 * Where bare Home ("/") goes instead of Today, or null when it shows Today.
 * An explicit `home=overview` link always shows Today.
 */
export function resolveStartupHref({
  startupPage,
  workspaceId,
  recentTasks,
  searchParams,
}: {
  startupPage: StartupPage;
  workspaceId: string | null;
  recentTasks: RecentTaskEntry[];
  searchParams: URLSearchParams;
}): string | null {
  if (!workspaceId || searchParams.get("home") === "overview") return null;
  if (startupPage === "threads") return linkToThreads(workspaceId);
  if (startupPage !== "last_task") return null;
  const recent = findMostRecentTaskForWorkspace(recentTasks, workspaceId);
  return recent ? linkToTask(recent.taskId) : null;
}
