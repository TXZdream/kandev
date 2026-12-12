import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  configureGitLabHost,
  clearGitLabToken,
  createReviewWatch,
  deleteIssueWatch,
  previewResetReviewWatch,
  resetIssueWatch,
  triggerReviewWatch,
  updateIssueWatch,
  createTaskMR,
  deleteTaskMR,
  fetchGitLabStatus,
  listWorkspaceTaskMRs,
  searchUserIssues,
  searchUserMRs,
  listProjectBranches,
} from "./gitlab-api";

const originalFetch = global.fetch;
const SELF_MANAGED_HOST = "https://gitlab.acme.corp";
const WORKSPACE_WITH_SPACE = "workspace one";
const PROJECT_PATH = "group/project";

function mockResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("gitlab-api — auth", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("fetchGitLabStatus scopes status to the selected workspace", async () => {
    fetchSpy.mockResolvedValueOnce(
      mockResponse({
        authenticated: true,
        username: "alice",
        auth_method: "pat",
        host: "https://gitlab.com",
        token_configured: true,
        required_scopes: ["api"],
      }),
    );
    const status = await fetchGitLabStatus({ workspaceId: WORKSPACE_WITH_SPACE });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const url = fetchSpy.mock.calls[0]![0] as string;
    expect(url).toContain("/api/v1/gitlab/status");
    expect(url).toContain(`workspace_id=${encodeURIComponent(WORKSPACE_WITH_SPACE)}`);
    expect(status.username).toBe("alice");
    expect(status.auth_method).toBe("pat");
  });

  it("clearGitLabToken issues DELETE", async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse({ cleared: true }));
    await clearGitLabToken({ workspaceId: "workspace-1" });
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe("DELETE");
  });

  it("configureGitLabHost PUTs the workspace host", async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse({ configured: true, host: SELF_MANAGED_HOST }));
    const result = await configureGitLabHost(SELF_MANAGED_HOST, { workspaceId: "workspace-1" });
    expect(result.host).toBe(SELF_MANAGED_HOST);
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({
      host: SELF_MANAGED_HOST,
      auth_method: "pat",
    });
  });
});

describe("gitlab-api — task MRs", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("listWorkspaceTaskMRs encodes the workspace id and hits /workspaces/:id/task-mrs", async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse({ task_mrs: {} }));
    await listWorkspaceTaskMRs("ws id/with slash");
    const url = fetchSpy.mock.calls[0]![0] as string;
    expect(url).toContain("/api/v1/gitlab/workspaces/");
    expect(url).toContain(encodeURIComponent("ws id/with slash"));
    expect(url).toContain("/task-mrs");
  });

  it("createTaskMR scopes the explicit link to the workspace", async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse({ id: "association-1", task_id: "task-1" }));
    await createTaskMR(
      {
        task_id: "task-1",
        repository_id: "repo-1",
        mr_url: `${SELF_MANAGED_HOST}/group/project/-/merge_requests/7`,
      },
      "ws-1",
    );
    const url = fetchSpy.mock.calls[0]![0] as string;
    expect(url).toContain("/api/v1/gitlab/task-mrs?workspace_id=ws-1");
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe("POST");
  });

  it("deleteTaskMR scopes unlink to the workspace and association", async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse({ deleted: true }));
    await deleteTaskMR("association/1", "ws-1");
    const url = fetchSpy.mock.calls[0]![0] as string;
    expect(url).toContain(`/api/v1/gitlab/task-mrs/${encodeURIComponent("association/1")}`);
    expect(url).toContain("workspace_id=ws-1");
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe("DELETE");
  });
});

describe("gitlab-api — user search", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("searchUserMRs builds the query string and disables cache", async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse({ mrs: [], total_count: 0 }));
    await searchUserMRs({
      workspaceId: "ws-1",
      filter: "assigned_to_me",
      customQuery: "labels=bug",
      page: 2,
      perPage: 25,
    });
    const url = fetchSpy.mock.calls[0]![0] as string;
    expect(url).toContain("/api/v1/gitlab/user/mrs");
    expect(url).toContain("workspace_id=ws-1");
    expect(url).toContain("filter=assigned_to_me");
    // custom_query gets URL-encoded by URLSearchParams.
    expect(url).toContain(`custom_query=${encodeURIComponent("labels=bug")}`);
    expect(url).toContain("page=2");
    expect(url).toContain("per_page=25");
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    // `cache` must be at the top level of fetch init; reading from
    // options.init.cache (as an earlier revision did) silently no-ops.
    expect(init.cache).toBe("no-store");
  });

  it("searchUserIssues builds the query string and disables cache", async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse({ issues: [], total_count: 0 }));
    await searchUserIssues({ workspaceId: "ws-2", filter: "created_by_me", perPage: 10 });
    const url = fetchSpy.mock.calls[0]![0] as string;
    expect(url).toContain("/api/v1/gitlab/user/issues");
    expect(url).toContain("workspace_id=ws-2");
    expect(url).toContain("filter=created_by_me");
    expect(url).toContain("per_page=10");
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.cache).toBe("no-store");
  });

  it("searchUserIssues includes the milestone param when set", async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse({ issues: [], total_count: 0 }));
    await searchUserIssues({ workspaceId: "ws-2", milestone: "Next" });
    const url = fetchSpy.mock.calls[0]![0] as string;
    expect(new URL(url).searchParams.get("milestone")).toBe("Next");
  });

  it("searchUserIssues omits the milestone param when empty, byte-identical to before", async () => {
    fetchSpy.mockResolvedValueOnce(mockResponse({ issues: [], total_count: 0 }));
    await searchUserIssues({ workspaceId: "ws-2", filter: "created_by_me", perPage: 10 });
    const withoutMilestone = fetchSpy.mock.calls[0]![0] as string;

    fetchSpy.mockResolvedValueOnce(mockResponse({ issues: [], total_count: 0 }));
    await searchUserIssues({
      workspaceId: "ws-2",
      filter: "created_by_me",
      perPage: 10,
      milestone: "",
    });
    const withEmptyMilestone = fetchSpy.mock.calls[1]![0] as string;

    expect(withEmptyMilestone).toBe(withoutMilestone);
    expect(new URL(withoutMilestone).searchParams.has("milestone")).toBe(false);
  });
});

describe("gitlab-api — workspace watch actions", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn().mockImplementation(() => Promise.resolve(mockResponse({})));
    global.fetch = fetchSpy as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("scopes create and every review action to the workspace", async () => {
    await createReviewWatch({
      workspace_id: WORKSPACE_WITH_SPACE,
      workflow_id: "workflow",
      workflow_step_id: "step",
      projects: [],
      agent_profile_id: "",
      executor_profile_id: "",
      prompt: "Review {{mr_url}}",
      repository_id: "repo",
      base_branch: "main",
      review_scope: "user",
      custom_query: "state=opened",
      poll_interval_seconds: 300,
      cleanup_policy: "auto",
      max_inflight_tasks: 3,
    });
    await triggerReviewWatch("watch/1", WORKSPACE_WITH_SPACE);
    await previewResetReviewWatch("watch/1", WORKSPACE_WITH_SPACE);

    for (const call of fetchSpy.mock.calls) {
      expect(call[0]).toContain(`workspace_id=${encodeURIComponent(WORKSPACE_WITH_SPACE)}`);
    }
  });

  it("scopes issue update, delete, and reset to the workspace", async () => {
    await updateIssueWatch("watch/2", "ws-2", { enabled: false });
    await deleteIssueWatch("watch/2", "ws-2");
    await resetIssueWatch("watch/2", "ws-2");

    for (const call of fetchSpy.mock.calls) {
      expect(call[0]).toContain("workspace_id=ws-2");
    }
  });

  it("encodes public and self-managed expected hosts when listing project branches", async () => {
    const expectedHosts = ["https://gitlab.com", SELF_MANAGED_HOST];
    await Promise.all(
      expectedHosts.map((expectedHost) =>
        listProjectBranches(WORKSPACE_WITH_SPACE, PROJECT_PATH, { expectedHost }),
      ),
    );

    expect(
      fetchSpy.mock.calls.map((call) =>
        new URL(call[0] as string).searchParams.get("expected_host"),
      ),
    ).toEqual(expectedHosts);
  });
});
