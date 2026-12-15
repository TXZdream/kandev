import { describe, expect, it } from "vitest";
import type { RecentTaskEntry } from "./recent-tasks";
import { resolveStartupHref } from "./startup-page";
import type { StartupPage } from "./types/http-user-settings";

const WORKSPACE_ID = "workspace-1";

function recentTask(taskId: string, workspaceId: string): RecentTaskEntry {
  return { taskId, title: taskId, visitedAt: "2026-07-31T10:00:00Z", workspaceId };
}

function resolve(
  startupPage: StartupPage,
  {
    query = "",
    workspaceId = WORKSPACE_ID as string | null,
    recentTasks = [] as RecentTaskEntry[],
  } = {},
) {
  return resolveStartupHref({
    startupPage,
    workspaceId,
    recentTasks,
    searchParams: new URLSearchParams(query),
  });
}

describe("resolveStartupHref", () => {
  it("shows Today by default", () => {
    expect(
      resolve("task_overview", { recentTasks: [recentTask("local", WORKSPACE_ID)] }),
    ).toBeNull();
  });

  it("opens Threads in the active workspace", () => {
    expect(resolve("threads", { query: `workspaceId=${WORKSPACE_ID}` })).toBe(
      `/threads?workspace=${WORKSPACE_ID}`,
    );
  });

  it("resumes the newest recent task of the active workspace", () => {
    const recentTasks = [
      recentTask("foreign", "workspace-2"),
      recentTask("newest", WORKSPACE_ID),
      recentTask("older", WORKSPACE_ID),
    ];
    expect(resolve("last_task", { recentTasks })).toBe("/t/newest");
    expect(resolve("last_task", { recentTasks: recentTasks.slice(0, 1) })).toBeNull();
  });

  it.each(["threads", "last_task"] as const)(
    "keeps Today for an explicit overview link or without a workspace (%s)",
    (startupPage) => {
      const recentTasks = [recentTask("local", WORKSPACE_ID)];
      expect(resolve(startupPage, { query: "home=overview", recentTasks })).toBeNull();
      expect(resolve(startupPage, { workspaceId: null, recentTasks })).toBeNull();
    },
  );
});
