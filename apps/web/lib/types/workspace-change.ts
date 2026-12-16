export type WorkspaceChangeKind =
  | "canvas.state"
  | "task_review.publish"
  | "task_plan.write"
  | "walkthrough.write"
  | "task_document.write"
  | "task_repository.base"
  | "integration.default"
  | "github.presets"
  | "settings.metadata"
  | "notification.name"
  | "user_settings.update"
  | "repository_set.update"
  | "workflow.update"
  | "workflow_step.create"
  | "workflow_step.update"
  | "workflow_step.reorder"
  | "agent.supports_mcp"
  | "agent_profile_mcp.enabled"
  | "agent_profile.update"
  | "task.update"
  | "task.dependency"
  | "task.stage"
  | "task.workflow"
  | "workspace.defaults";

export type WorkspaceChangeStatus = "applied" | "undone";

/** One journaled reversible change, as the backend change journal returns it. */
export type WorkspaceChange = {
  id: string;
  workspace_id: string;
  actor_user_id: string;
  session_id?: string;
  task_id?: string;
  source: "assistant" | "user";
  kind: WorkspaceChangeKind;
  container_id: string;
  resource_id: string;
  before: unknown;
  after: unknown;
  status: WorkspaceChangeStatus;
  created_at: string;
  undone_at?: string;
  /** Set on a live change that running sessions have yet to pick up. */
  applying?: boolean;
  apply_failed?: boolean;
  apply_effective?: boolean;
};

export type WorkspaceChangeEventPayload = {
  workspace_id: string;
  change: WorkspaceChange;
};

/** Every session an applying change affects now runs with it. */
export type WorkspaceChangeEffectivePayload = {
  workspace_id: string;
  change_id: string;
};
