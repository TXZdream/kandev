// Parses the create_task_from_goal_kandev tool result (see
// apps/backend/internal/mcp/handlers/goal_task.go).

export type GoalTaskChoice = { id: string; name: string; reason?: string };

export type GoalTaskResult = {
  status?: "resolved" | "ambiguous" | "no_repository" | "no_workflow";
  workspaceId?: string;
  repository?: GoalTaskChoice;
  workflow?: GoalTaskChoice;
  agentProfileId?: string;
  candidates: GoalTaskChoice[];
  task?: { id: string; title?: string };
};

const STATUSES = new Set(["resolved", "ambiguous", "no_repository", "no_workflow"]);

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function asChoice(value: unknown): GoalTaskChoice | undefined {
  const record = asRecord(value);
  const id = asString(record?.id);
  if (!record || !id) return undefined;
  return { id, name: asString(record.name) ?? id, reason: asString(record.reason) };
}

function asTask(value: unknown): GoalTaskResult["task"] {
  const record = asRecord(value);
  const id = asString(record?.id);
  return id ? { id, title: asString(record?.title) } : undefined;
}

export function parseGoalTaskResult(result: unknown): GoalTaskResult {
  const record = asRecord(result);
  if (!record) return { candidates: [] };
  const status = asString(record.status);
  const candidates = Array.isArray(record.candidates)
    ? record.candidates.map(asChoice).filter((item): item is GoalTaskChoice => !!item)
    : [];
  return {
    status: status && STATUSES.has(status) ? (status as GoalTaskResult["status"]) : undefined,
    workspaceId: asString(record.workspace_id),
    repository: asChoice(record.repository),
    workflow: asChoice(record.workflow),
    agentProfileId: asString(record.agent_profile_id),
    candidates,
    task: asTask(record.task),
  };
}
