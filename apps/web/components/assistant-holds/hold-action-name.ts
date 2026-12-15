import type { AssistantHold } from "@/lib/types/assistant-hold";

/** Localized action names; unknown actions fall back to the backend summary. */
const ACTION_KEYS: Record<string, string> = {
  "mcp.invoke_plugin_tool": "chat:holdActionRunPluginTool",
  "mcp.create_executor_profile": "chat:holdActionCreateExecutorProfile",
  "mcp.update_executor_profile": "chat:holdActionUpdateExecutorProfile",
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

const EXECUTOR_FIELDS: Record<string, string> = {
  owner_user_id: "executors:ownershipProfile",
  mcp_policy: "executors:mcpPolicy",
  config: "chat:holdExecutorConfig",
  prepare_script: "executors:prepareScript",
  cleanup_script: "executors:cleanupScript",
  env_vars: "executors:environmentVariables",
};

export function holdAffectedNames(hold: AssistantHold, t: (key: string) => string): string {
  return hold.affected
    .map((item) => {
      const key = item.kind === "executor_field" ? EXECUTOR_FIELDS[item.id] : undefined;
      return key ? t(key) : item.name || item.id;
    })
    .filter(Boolean)
    .join(", ");
}
