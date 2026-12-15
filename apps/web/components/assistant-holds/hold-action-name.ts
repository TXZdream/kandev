import type { AssistantHold } from "@/lib/types/assistant-hold";

/** Localized action names; unknown actions fall back to the backend summary. */
const ACTION_KEYS: Record<string, string> = {
  "mcp.update_mcp_config": "chat:holdMCPReplace",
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
  if (hold.action === "mcp.update_settings") {
    if (hold.affected[0]?.kind === "agent_profile_mcp") return t("chat:holdMCPReplace");
    if (hold.affected[0]?.kind === "executor") return t("chat:holdActionUpdateExecutor");
    if (hold.affected[0]?.kind === "executor_profile")
      return t("chat:holdActionUpdateExecutorProfile");
  }
  const key = ACTION_KEYS[hold.action];
  return key ? t(key) : hold.summary;
}

const EXECUTOR_FIELDS: Record<string, string> = {
  type: "executors:executorType",
  status: "executors:status",
  resumable: "chat:holdExecutorResumable",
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
      if (item.kind === "mcp_enabled")
        return t(item.id === "on" ? "settings:mcpEnabled" : "settings:mcpDisabled");
      if (item.kind === "mcp_set") return `${t("chat:holdMCPSet")} ${item.id}`;
      if (item.kind === "mcp_remove") return `${t("chat:holdMCPRemove")} ${item.id}`;
      if (
        item.kind === "executor_field" &&
        item.id === "owner_user_id" &&
        hold.action === "mcp.update_settings" &&
        hold.affected[0]?.kind === "executor"
      )
        return t("executors:ownershipExecutor");
      const key = item.kind === "executor_field" ? EXECUTOR_FIELDS[item.id] : undefined;
      return key ? t(key) : item.name || item.id;
    })
    .filter(Boolean)
    .join(", ");
}
