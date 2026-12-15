import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@kandev/ui/tooltip";
import { StateProvider } from "@/components/state-provider";
import type { AppState } from "@/lib/state/store";
import type { TaskPR } from "@/lib/types/github";
import { TaskThreadPRStatus } from "./task-thread-code-host";

vi.mock("@/lib/api/domains/github-api", () => ({
  listTaskPRs: vi.fn(() => new Promise(() => {})),
  getTaskCIAutomationOptions: vi.fn(() => new Promise(() => {})),
}));
vi.mock("@/components/github/pr-status-chip", () => ({
  PRStatusChip: () => <span data-testid="pr-status-chip" />,
}));

const TASK_ID = "task-1";

function pr(state: TaskPR["state"]): TaskPR {
  return {
    id: "pr-1",
    workspace_id: "ws-1",
    task_id: TASK_ID,
    owner: "o",
    repo: "r",
    pr_number: 7,
    pr_url: "https://github.com/o/r/pull/7",
    pr_title: "Change",
    head_branch: "feat",
    base_branch: "main",
    author_login: "alice",
    state,
    review_state: "",
    checks_state: "",
    mergeable_state: "",
    review_count: 0,
    pending_review_count: 0,
    comment_count: 0,
    unresolved_review_threads: 0,
    checks_total: 0,
    checks_passing: 0,
    additions: 0,
    deletions: 0,
    created_at: "",
    merged_at: null,
    closed_at: null,
    last_synced_at: null,
    updated_at: "",
  };
}

function renderWith(prs: TaskPR[]) {
  const initialState = { taskPRs: { byTaskId: { [TASK_ID]: prs } } } as Partial<AppState>;
  return render(
    <StateProvider initialState={initialState}>
      <TooltipProvider>
        <TaskThreadPRStatus taskId={TASK_ID} />
      </TooltipProvider>
    </StateProvider>,
  );
}

afterEach(cleanup);

describe("TaskThreadPRStatus", () => {
  it.each(["merged", "closed"] as const)(
    "keeps a single %s PR visible as its state icon",
    (state) => {
      renderWith([pr(state)]);
      expect(screen.getByTestId(`pr-task-icon-${TASK_ID}`).getAttribute("data-pr-state")).toBe(
        state,
      );
      expect(screen.queryByTestId("pr-status-chip")).toBeNull();
    },
  );

  it("shows the CI chip while the PR is open", () => {
    renderWith([pr("open")]);
    expect(screen.getByTestId("pr-status-chip")).not.toBeNull();
    expect(screen.queryByTestId(`pr-task-icon-${TASK_ID}`)).toBeNull();
  });
});
