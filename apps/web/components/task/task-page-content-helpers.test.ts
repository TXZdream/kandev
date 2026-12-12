import { describe, expect, it } from "vitest";
import {
  taskId as toTaskId,
  workflowId as toWorkflowId,
  workspaceId as toWorkspaceId,
  type Repository,
  type Task,
} from "@/lib/types/http";
import type { KanbanState } from "@/lib/state/slices";
import {
  buildTaskFromKanban,
  resolveEffectiveTask,
  resolveTaskPullRequestProps,
} from "./task-page-content-helpers";

type KanbanTask = KanbanState["tasks"][number];
const ARCHIVED_AT = "2026-07-19T00:00:00Z";
const FRESH_KANBAN_UPDATED_AT = "2026-07-20T00:00:00Z";

function makeArchivedTaskDetails(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    title: "Archived task",
    description: "",
    workflow_step_id: "step-1",
    position: 0,
    state: "TODO",
    workspace_id: "ws-1",
    workflow_id: "wf-1",
    priority: "medium",
    repositories: [],
    created_at: "",
    updated_at: ARCHIVED_AT,
    archived_at: ARCHIVED_AT,
    ...overrides,
  } as Task;
}

function makeKanbanTask(overrides: Partial<KanbanTask> = {}): KanbanTask {
  return {
    id: "task-1",
    title: "Restored task",
    workflowStepId: "step-1",
    position: 0,
    state: "TODO",
    ...overrides,
  } as KanbanTask;
}

describe("resolveTaskPullRequestProps", () => {
  it("supports the office task shape while preserving policy targets", () => {
    const props = resolveTaskPullRequestProps(
      {
        title: "Open a pull request",
        repositories: [
          {
            repository_id: "repo-1",
            base_branch: "develop",
            branch_policy_pull_request_target: "main",
          },
        ],
      } as unknown as Task,
      [{ id: "repo-1", name: "kandev" } as Repository],
    );

    expect(props).toMatchObject({
      baseBranch: "develop",
      pullRequestTarget: "main",
      pullRequestTargetsByRepository: { "repo-1": "main", kandev: "main" },
      taskTitle: "Open a pull request",
    });
  });
});

describe("resolveEffectiveTask archived state", () => {
  it("retains available workspace, repository, and recovery context in a task projection", () => {
    const task = buildTaskFromKanban(
      makeKanbanTask({
        workspaceId: "workspace-1",
        primarySessionId: "session-1",
        repositories: [
          { id: "source-1", repository_id: "repo-1", base_branch: "main", position: 0 },
        ],
        workspaceOrphaned: true,
        interrupted: true,
        isFromOffice: true,
        taskPendingAction: "clarification",
        runnerEditable: false,
      }),
    );
    expect(task).toMatchObject({
      workspace_id: "workspace-1",
      primary_session_id: "session-1",
      repositories: [{ repository_id: "repo-1", task_id: "task-1" }],
      workspace_orphaned: true,
      interrupted: true,
      is_from_office: true,
      task_pending_action: "clarification",
      runner_editable: false,
    });
  });

  it("preserves a non-default priority for kanban-only tasks", () => {
    const resolved = buildTaskFromKanban(makeKanbanTask({ priority: "high" }));

    expect(resolved.priority).toBe("high");
  });

  it("builds a kanban-only task with its metadata", () => {
    const metadata = { port_forwarding_enabled: true };
    const resolved = resolveEffectiveTask(null, null, makeKanbanTask({ metadata }), "task-1");

    expect(resolved?.metadata).toEqual(metadata);
  });

  it("uses live kanban metadata while preserving base metadata when omitted", () => {
    const base = makeArchivedTaskDetails({ metadata: { port_forwarding_enabled: false } });
    const enabled = resolveEffectiveTask(
      base,
      null,
      makeKanbanTask({
        metadata: { port_forwarding_enabled: true },
        updatedAt: FRESH_KANBAN_UPDATED_AT,
      }),
      "task-1",
    );
    expect(enabled?.metadata).toEqual({ port_forwarding_enabled: true });

    const omitted = resolveEffectiveTask(base, null, makeKanbanTask(), "task-1");
    expect(omitted?.metadata).toEqual({ port_forwarding_enabled: false });
  });

  it("prefers live kanban title/state while preserving base-only fields", () => {
    const taskDetails = makeArchivedTaskDetails({ archived_at: null });
    const kanbanTask = makeKanbanTask({
      title: "Live title",
      state: "IN_PROGRESS",
      updatedAt: FRESH_KANBAN_UPDATED_AT,
    });

    const resolved = resolveEffectiveTask(taskDetails, null, kanbanTask, "task-1");

    expect(resolved?.title).toBe("Live title");
    expect(resolved?.state).toBe("IN_PROGRESS");
    expect(resolved?.workspace_id).toBe("ws-1");
  });

  it("does not copy IDs from rejected task details into a kanban-only placeholder", () => {
    const unrelatedTask = makeArchivedTaskDetails({
      id: toTaskId("other-task"),
      workspace_id: toWorkspaceId("other-workspace"),
      workflow_id: toWorkflowId("other-workflow"),
    });
    const kanbanTask = makeKanbanTask({ id: toTaskId("task-1") });

    const resolved = resolveEffectiveTask(unrelatedTask, null, kanbanTask, "task-1");

    expect(resolved?.workspace_id).toBe("");
    expect(resolved?.workflow_id).toBe("");
  });
});
