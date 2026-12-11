import type { AssistantHold } from "@/lib/types/assistant-hold";

/** Localized action names; unknown actions fall back to the backend summary. */
const ACTION_KEYS: Record<string, string> = {
  "mcp.delete_task": "chat:holdActionDeleteTask",
  "mcp.delete_workflow": "chat:holdActionDeleteWorkflow",
  "mcp.delete_workflow_step": "chat:holdActionDeleteWorkflowStep",
  "mcp.delete_agent_profile": "chat:holdActionDeleteAgentProfile",
  "mcp.delete_executor_profile": "chat:holdActionDeleteExecutorProfile",
  "mcp.delete_task_plan": "chat:holdActionDeleteTaskPlan",
};

export function holdActionName(hold: AssistantHold, t: (key: string) => string): string {
  const key = ACTION_KEYS[hold.action];
  return key ? t(key) : hold.summary;
}

export function holdAffectedNames(hold: AssistantHold): string {
  return hold.affected
    .map((item) => item.name || item.id)
    .filter(Boolean)
    .join(", ");
}
