import type { AssistantHold } from "@/lib/types/assistant-hold";

function switchLabel(t: (key: string) => string, enabled: boolean) {
  return t(enabled ? "chat:holdAutomationOn" : "chat:holdAutomationOff");
}

/** Localized action names; unknown actions fall back to the backend summary. */
const ACTION_KEYS: Record<string, string> = {
  "mcp.update_task_pr_automation": "chat:holdReviewAutomation",
  "mcp.update_task_mr_automation": "chat:holdReviewAutomation",
  "mcp.update_task_change_request_automation": "chat:holdReviewAutomation",
  "mcp.message_task": "chat:holdInterrupt",
  "mcp.stop_task": "chat:holdStopChild",
  "mcp.spawn_session": "chat:holdSpawn",
  "mcp.create_canvas": "canvases:createCanvas",
  "mcp.publish_canvas": "chat:holdPublishCanvas",
  "mcp.create_workflow": "chat:holdWorkflowCreate",
  "mcp.import_workflow": "workflows:importWorkflowsTitle",
  "mcp.link_column_automation": "kanban:columnExisting",
  "mcp.create_automation": "automations:newAutomation",
  "mcp.create_shared_prompt": "chat:holdPromptCreate",
  "mcp.update_shared_prompt": "chat:holdPromptEdit",
  "mcp.create_agent_profile": "agents:createProfile",
  "mcp.update_agent_profile": "agents:editProfile",
  "mcp.update_mcp_config": "chat:holdMCPReplace",
  "mcp.invoke_plugin_tool": "chat:holdActionRunPluginTool",
  "mcp.create_executor_profile": "chat:holdActionCreateExecutorProfile",
  "mcp.update_executor_profile": "chat:holdActionUpdateExecutorProfile",
  "mcp.add_branch_to_task": "chat:holdBranch",
  "mcp.add_workspace_sources": "chat:holdSources",
  "mcp.transfer_task": "chat:holdTransfer",
  "mcp.archive_task": "tasks:archiveTask",
  "mcp.delete_task": "chat:holdActionDeleteTask",
  "mcp.delete_workflow": "chat:holdActionDeleteWorkflow",
  "mcp.delete_workflow_step": "chat:holdActionDeleteWorkflowStep",
  "mcp.delete_agent_profile": "chat:holdActionDeleteAgentProfile",
  "mcp.delete_executor_profile": "chat:holdActionDeleteExecutorProfile",
  "mcp.delete_walkthrough": "chat:holdActionDeleteWalkthrough",
  "task.walkthrough.delete": "chat:holdActionDeleteWalkthrough",
  "mcp.delete_task_plan": "chat:holdActionDeleteTaskPlan",
};

const ISSUE_WATCH_LABEL = "github:editIssueWatch";
const SETTINGS_KEYS: Record<string, string> = {
  utility_agent: "settings:utilityAgentDialogEditTitle",
  editor: "settings:editors",
  notification_provider: "settings:notifications",
  storage_maintenance: "system:storageScheduledMaintenance",
  runtime_flag: "system:navFeatureToggles",
  github_settings: "chat:holdGitHubAccess",
  jira_issue_watch: ISSUE_WATCH_LABEL,
  linear_issue_watch: ISSUE_WATCH_LABEL,
  sentry_issue_watch: ISSUE_WATCH_LABEL,
  github_issue_watch: ISSUE_WATCH_LABEL,
  github_review_watch: "github:editReviewWatch",
  gitlab_issue_watch: ISSUE_WATCH_LABEL,
  gitlab_review_watch: "github:editReviewWatch",
  repository_settings: "chat:holdRepositoryEdit",
  repository_script: "chat:holdScriptEdit",
  repository_set: "workspaces:repositorySetsEditTitle",
  environment: "chat:holdEnvironmentEdit",
  automation: "chat:holdAutomationEdit",
  automation_trigger: "chat:holdTriggerEdit",
  shared_prompt: "chat:holdPromptEdit",
  agent_profile: "agents:editProfile",
  agent_profile_mcp: "chat:holdMCPReplace",
  executor: "chat:holdActionUpdateExecutor",
  executor_profile: "chat:holdActionUpdateExecutorProfile",
};

export function holdActionName(hold: AssistantHold, t: (key: string) => string): string {
  const reviewKey = reviewActionKey(hold);
  if (reviewKey) return t(reviewKey);
  const target = hold.affected[0]?.kind;
  if (
    hold.action === "mcp.update_agent" ||
    (hold.action === "mcp.update_settings" && target === "agent")
  ) {
    return t(
      hold.affected.some((item) => item.kind === "clear_path")
        ? "chat:holdAgentPathClear"
        : "chat:holdAgentPathSet",
    );
  }
  if (hold.action === "mcp.update_settings" && target && SETTINGS_KEYS[target])
    return t(SETTINGS_KEYS[target]);
  const key = ACTION_KEYS[hold.action];
  return key ? t(key) : hold.summary;
}

export function profileFieldLabels(t: (key: string) => string): Record<string, string> {
  return {
    name: t("agents:profileName"),
    model: t("agents:model"),
    fallback_model: t("settings:agentFallback"),
    auto_fallback: t("settings:autoFallbackHelpTitle"),
    require_exact_model: t("settings:requireExactModel"),
    allow_indexing: t("common:allowIndexing"),
    auto_approve: t("settings:autoApprove"),
    cli_passthrough: t("common:cliPassthrough"),
    enabled: t("agents:enabled"),
    cursor_mcp_auth_enabled: t("agents:cursorMcpAuthLabel"),
    cursor_plugins_mcp_enabled: t("agents:cursorPluginsMcpLabel"),
    mode: t("common:mode"),
    config_options: t("agents:providerOptionsHeading"),
    cli_flags: t("agents:agentCliFlags"),
    env_vars: t("executors:environmentVariables"),
    command_prefix: t("agents:commandPrefix"),
    copilot_selected_plugins: t("agents:copilotPluginsTitle"),
    dynamic: t("agents:dynamicProfileSettings"),
    force: t("agents:disableProfileAnyway"),
    execution_grade: t("system:sessionCapacityGradeName"),
    devin_sandbox_inherited: t("agents:devinSandboxLabel"),
    provider_kind: t("agents:providerKindLabel"),
    provider_base_url: t("agents:providerBaseUrlLabel"),
    provider_api_key_secret_id: t("agents:providerApiKeyLabel"),
    mcp_selection_mode: t("agents:cursorMcpSelectionMode"),
    mcp_selected_servers: t("settings:mcpServers"),
  };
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
  const kind = hold.affected[0]?.kind;

  const integration = integrationNames(hold, t);
  if (integration) return integration;
  if (EXECUTION_FIELDS[kind]) return repositoryNames(hold, t);
  if (hold.action === "mcp.import_workflow")
    return hold.affected
      .map((item) =>
        [
          t(item.kind === "workflow_skip" ? "chat:holdWorkflowSkip" : "workflows:import"),
          item.name,
        ].join(" "),
      )
      .join(", ");
  if (kind === "review_automation") return reviewAutomationNames(hold, t);
  if (isAutomationHold(hold)) return automationNames(hold, t);
  if (kind === "shared_prompt")
    return hold.affected
      .map((item) => {
        if (item.kind === "prompt_content") return t("chat:holdPromptContent");
        if (item.kind === "prompt_name") return [t("chat:holdPromptName"), item.id].join(" ");
        return item.name || item.id;
      })
      .join(", ");
  if (hold.action === "mcp.add_branch_to_task" || hold.action === "mcp.add_workspace_sources")
    return sourceNames(hold, t);
  if (hold.affected[1]?.kind === "review_old") {
    const [task, current, next] = hold.affected;
    return [
      task.name || task.id,
      [t("chat:holdReviewCurrent"), current.name].join(" "),
      [t("chat:holdReviewNew"), next?.name].join(" "),
    ].join(", ");
  }
  const profile = hold.affected.some((item) => item.kind === "profile_field")
    ? profileFieldLabels(t)
    : undefined;
  return hold.affected
    .map((item) => {
      if (item.kind === "clear_path") return "";
      if (item.kind === "profile_approval")
        return [
          t("settings:autoApprove"),
          t(
            item.id === "on" ? "settings:builtinMcp.choices.on" : "settings:builtinMcp.choices.off",
          ),
        ].join(" ");
      if (item.kind === "profile_field") return profile?.[item.id] ?? item.id;
      if (item.kind === "mcp_enabled")
        return t(item.id === "on" ? "settings:mcpEnabled" : "settings:mcpDisabled");
      if (item.kind === "mcp_set") return `${t("chat:holdMCPSet")} ${item.id}`;
      if (item.kind === "mcp_remove") return `${t("chat:holdMCPRemove")} ${item.id}`;
      if (item.kind !== "executor_field") return item.name || item.id;
      return executorFieldName(hold, item.id, item.name, t);
    })
    .filter(Boolean)
    .join(", ");
}

function executorFieldName(
  hold: AssistantHold,
  id: string,
  value: string | undefined,
  t: (key: string) => string,
) {
  const key = executorLabel(hold, id);
  if (!key) return value || id;
  if (id === "owner_user_id" && value === "shared")
    return [t(key), t("executors:ownershipShared")].join(" ");
  if (id === "owner_user_id" && value === "private")
    return [t(key), t("workspaces:teamAccess.visibilityPrivate")].join(" ");
  return t(key);
}

function executorLabel(hold: AssistantHold, id: string) {
  if (
    id === "owner_user_id" &&
    hold.action === "mcp.update_settings" &&
    hold.affected[0]?.kind === "executor"
  )
    return "executors:ownershipExecutor";
  return EXECUTOR_FIELDS[id];
}

function sourceNames(hold: AssistantHold, t: (key: string) => string) {
  return hold.affected
    .map((item) => {
      if (item.kind === "base_branch") return [t("task:baseBranch"), item.id].join(" ");
      if (item.kind === "checkout_branch") return [t("task:branch"), item.id].join(" ");
      if ((item.kind === "folder" || item.kind === "repository") && item.name)
        return [item.name, "(" + item.id + ")"].join(" ");

      return item.name || item.id;
    })
    .join(", ");
}

export function reviewActionKey(hold: AssistantHold) {
  switch (hold.affected[1]?.kind) {
    case "review_old":
      return "chat:holdReviewReplace";
    case "review_unlink":
      return "chat:holdReviewUnlink";
    case "review_link":
    case "review_link_existing":
      return "chat:holdReviewLink";
    default:
      return undefined;
  }
}

export function isAutomationHold(hold: AssistantHold) {
  const kind = hold.affected[0]?.kind;
  return kind === "automation" || kind === "automation_trigger";
}

const AUTOMATION_FIELDS: Record<string, string> = {
  name: "automations:nameLabel",
  description: "task:description",
  workflow_id: "automations:workflowLabel",
  workflow_step_id: "common:step",
  agent_profile_id: "automations:agentProfileLabel",
  executor_profile_id: "automations:executorProfileLabel",
  repositories: "automations:repositoryLabel",
  prompt: "automations:instructionsLabel",
  task_title_template: "automations:taskTitleLabel",
  max_concurrent_runs: "automations:maxConcurrentRuns",
  continuation_policy: "automations:contextBetweenRunsTitle",
  retry_policy: "automations:retryTitle",
  follow_up_prompt: "automations:followUpPromptLabel",
  pr_continuation_step_id: "automations:prContinuationStepLabel",
  pr_merged_action: "automations:prMergedActionLabel",
  pr_closed_action: "automations:prClosedActionLabel",
  task_mode: "automations:taskModeTitle",
  repository_mode: "automations:repositoryModeTitle",
  config: "common:settings",
};

const AUTOMATION_POLICIES: Record<string, string> = {
  keep: "automations:prEndActionKeep",
  archive: "automations:prEndActionArchive",
  delete: "automations:prEndActionDelete",
  disabled: "automations:retryDisabledTitle",
  finite: "automations:retryFiniteTitle",
  infinite: "automations:retryInfiniteTitle",
};

function automationValue(id: string, name: string | undefined, t: (key: string) => string) {
  if (!name || !["pr_merged_action", "pr_closed_action", "retry_policy"].includes(id)) return name;
  const key = AUTOMATION_POLICIES[name];
  if (!key) return undefined;
  return name === "delete" ? [t(key), t("automations:prEndActionDeleteWarning")].join(" ") : t(key);
}

function automationNames(hold: AssistantHold, t: (key: string) => string) {
  const state = (value?: string) => switchLabel(t, value === "enabled");
  return hold.affected
    .map((item) => {
      if (item.kind === "automation_state") return state(item.id);
      if (item.kind === "trigger_state") return [item.name, state(item.id)].join(" ");
      if (item.kind === "trigger") return [item.name, item.id].join(" ");
      if (item.kind !== "automation_field") return item.name || item.id;
      if (item.id === "enabled") return state(item.name);
      const key = AUTOMATION_FIELDS[item.id];
      return [key ? t(key) : item.id, automationValue(item.id, item.name, t)]
        .filter(Boolean)
        .join(" ");
    })
    .join(", ");
}

const REVIEW_SWITCHES: Record<string, string> = {
  auto_fix_enabled: "github:autoFix",
  auto_merge_enabled: "github:autoMerge",
  prompt_on_review_requested: "gitlab:mrAutomationReviewRequestedLabel",
  prompt_on_merged: "github:merged",
  prompt_on_closed: "github:closed",
};

function reviewAutomationNames(hold: AssistantHold, t: (key: string) => string) {
  return hold.affected
    .map((item) => {
      if (item.kind === "review_prompt")
        return [item.name, t("github:taskAutoFixPrompt")].join(" ");
      if (item.kind !== "review_switch") return item.name || item.id;
      const state = switchLabel(t, item.name === "enabled");
      return [t(REVIEW_SWITCHES[item.id]), state].join(" ");
    })
    .join(", ");
}

const REPOSITORY_FIELDS: Record<string, string> = {
  name: "workspaces:repositoryName",
  source_type: "office:sourceType",
  local_path: "workspaces:localPath",
  remote_url: "workspaces:remoteRepository",
  default_branch: "workspaces:branchPolicyBaseBranch",
  worktree_branch_template: "workspaces:worktreeBranchTemplate",
  worktree_branch_prefix: "chat:holdBranchPrefix",
  pull_before_worktree: "workspaces:alwaysPullBeforeWorktree",
  setup_script: "workspaces:setupScript",
  cleanup_script: "workspaces:cleanupScript",
  dev_script: "workspaces:devScript",
  copy_files: "workspaces:copyFiles",
  secret_bindings: "workspaces:environmentSecrets",
};

const EXECUTION_FIELDS: Record<string, Record<string, string>> = {
  repository_settings: REPOSITORY_FIELDS,
  repository_script: { name: "workspaces:scriptName", command: "settings:command" },
  repository_set: {
    name: "workspaces:repositorySetsNameLabel",
    description: "task:description",
    repository_ids: "workspaces:repositorySetsMembersLabel",
    repositories: "workspaces:repositorySetsMembersLabel",
  },
  environment: {
    name: "executors:name",
    kind: "chat:holdEnvironmentKind",
    worktree_root: "chat:holdWorktreeRoot",
    image_tag: "executors:imageTag",
    dockerfile: "executors:dockerfile",
    build_config: "chat:holdBuildConfig",
  },
};

function repositoryNames(hold: AssistantHold, t: (key: string) => string) {
  const [target, ...items] = hold.affected;
  const labels = new Set<string>();
  const related: string[] = [];
  for (const item of items) {
    if (item.kind === "set_base_branch") {
      const branch = item.name || t("workspaces:repositorySetsTaskDefaultNoBranch");
      related.push([t("workspaces:repositorySetsBaseBranchLabel"), branch].join(" "));
      continue;
    }
    if (item.kind === "set_member" || item.kind === "parent_repository") {
      related.push(item.name || item.id);
      continue;
    }
    const key = item.id.startsWith("provider")
      ? "chat:holdRepositoryProvider"
      : EXECUTION_FIELDS[target.kind][item.id];
    labels.add(key ? t(key) : item.id);
  }
  return [target.name || target.id, ...labels, ...related].join(", ");
}

const WATCH_PROVIDERS: Record<string, string> = {
  jira: "Jira",
  linear: "Linear",
  sentry: "Sentry",
  github: "GitHub",
  gitlab: "GitLab",
};
const CLEANUP_KEYS: Record<string, string> = {
  always: "github:cleanupPolicyAlways",
  auto: "github:cleanupPolicyAuto",
  never: "github:cleanupPolicyNever",
};
const WATCH_FIELDS: Record<string, string> = {
  workflow_id: "automations:workflowLabel",
  workflow_step_id: "common:step",
  repository_id: "automations:repositoryLabel",
  base_branch: "task:baseBranch",
  agent_profile_id: "automations:agentProfileLabel",
  executor_profile_id: "automations:executorProfileLabel",
  prompt: "automations:instructionsLabel",
  poll_interval_seconds: "github:pollIntervalSeconds",
  max_inflight_tasks: "linear:maxInflightTasks",
  custom_query: "github:customQuery",
  filter: "github:filter",
  repos: "workspaces:repositories",
  projects: "linear:projects",
  labels: "github:labels",
  sort_by: "office:sortBy",
  review_scope: "gitlab:reviewScope",
  jql: "github:customQuery",
};

function watchNames(hold: AssistantHold, t: (key: string) => string) {
  const [target, ...items] = hold.affected;
  const provider = WATCH_PROVIDERS[target.kind.split("_")[0]];
  const fields = items.map(({ id, name }) => {
    if (id === "enabled") return switchLabel(t, name === "enabled");
    if (id === "cleanup_policy" && name && CLEANUP_KEYS[name])
      return [t("gitlab:cleanupPolicy"), t(CLEANUP_KEYS[name])].join(" ");
    const key = WATCH_FIELDS[id.replace(/[A-Z]/g, (letter) => "_" + letter.toLowerCase())];
    return key ? t(key) : id;
  });
  return [[provider, target.id].join(" "), ...fields].join(", ");
}

const GITHUB_MODES: Record<string, string> = {
  all: "github:allRepositories",
  selected: "github:selectedRepositories",
  orgs: "github:organizations",
  repos: "workspaces:repositories",
  managed: "github:managedWorkspaceCredentials",
  executor: "github:inheritExecutorGitCredentials",
};
const GITHUB_FIELDS: Record<string, string> = {
  task_git_credentials_mode: "github:taskGitAccess",
  repo_scope_mode: "github:repositoryScope",
  repo_scope_orgs: "github:organizations",
  repo_scope_repos: "workspaces:repositories",
  saved_presets: "task:presets",
  default_query_presets: "github:defaultQueries",
};

const CLEANUP_CONSENT: Record<string, string[]> = {
  retain: ["task:deleteKeepFilesOption"],
  delete: ["chat:holdCleanWorktree"],
  discard: ["task:discardWorktreeChanges"],
  unverified: ["task:discardWorktreeChanges", "task:deleteUnverifiedWorkspaceOption"],
};

const CANVAS_FIELDS: Record<string, string> = {
  canvas_read: "canvases:permissionReads",
  canvas_write: "canvases:permissionWrites",
  canvas_origin: "canvases:permissionExternalOrigins",
  canvas_event: "canvases:permissionEvents",
  canvas_version: "canvases:packageVersion",
};

function canvasNames(hold: AssistantHold, t: (key: string) => string) {
  return hold.affected
    .map(({ kind, id, name }) => {
      if (kind === "canvas_state") return t("canvases:permissionSharedState");
      const key = CANVAS_FIELDS[kind];
      return key ? [t(key), name || id].join(" ") : name || id;
    })
    .join(" · ");
}

function sessionNames(hold: AssistantHold, t: (key: string) => string) {
  return hold.affected
    .map(({ kind, id, name }, index) => {
      if (kind === "task_session" || kind === "session_name")
        return [t("executors:session"), name || index].join(" ");
      if (kind === "agent_profile") return [t("chat:agentProfile"), name || id].join(" ");
      return name || id;
    })
    .join(" · ");
}

function specializedNames(hold: AssistantHold, t: (key: string) => string) {
  if (
    hold.action === "mcp.message_task" ||
    hold.action === "mcp.stop_task" ||
    hold.action === "mcp.spawn_session"
  )
    return sessionNames(hold, t);
  if (hold.affected[0]?.kind === "canvas") return canvasNames(hold, t);
  if (hold.action === "mcp.transfer_task" && hold.affected.length === 7) {
    const [task, ...path] = hold.affected.map((item) => item.name || item.id);
    const source = path.slice(0, 3).join(" / ");
    const destination = path.slice(3).join(" / ");
    return [task, [source, destination].join(" → ")].join(" · ");
  }
  const [target, ...fields] = hold.affected;
  if (fields[0]?.kind === "task_cleanup") {
    const keys = CLEANUP_CONSENT[fields[0].id] ?? [];
    return [target.name || target.id, ...keys.map((key) => t(key))].join(", ");
  }
  return settingsNames(hold, t);
}

function settingsNames(hold: AssistantHold, t: (key: string) => string) {
  const [target, ...fields] = hold.affected;
  if (fields[0]?.kind === "managed_field" || fields[0]?.kind === "managed_option")
    return managedNames(hold, t);
  if (target?.kind?.endsWith("_watch")) return watchNames(hold, t);
  if (target?.kind !== "github_settings") return undefined;
  return [
    target.name || target.id,
    ...fields.map(({ id, name }) => {
      const label = t(GITHUB_FIELDS[id]);
      if (id.endsWith("_presets")) return label;
      if (id.endsWith("_mode") && name) return [label, t(GITHUB_MODES[name])].join(" ");
      return [label, name || "∅"].join(" ");
    }),
  ].join(", ");
}

const MANAGED_FIELDS: Record<string, string> = {
  name: "settings:name",
  description: "task:description",
  enabled: "agents:enabled",
  agent_id: "common:agent",
  agent_profile_id: "settings:utilityAgentProfile",
  model: "common:model",
  profile_binding_state: "common:mode",
  prompt: "settings:utilityAgentPromptTemplate",
  config: "common:settings",
  type: "office:type",
  kind: "office:type",
  events: "settings:notificationEvents",
  override: "system:featureToggleSourceOverride",
  check_interval_hours: "system:storageCheckIntervalLabel",
  idle_for_minutes: "system:storageIdleLabel",
  orphan_grace_hours: "system:storageOrphanGraceLabel",
  quarantine_retention_hours: "system:storageQuarantineRetentionLabel",
  "docker.build_cache_enabled": "system:storageDockerBuildCache",
  "docker.build_cache_keep_bytes": "chat:holdBuildCacheKeep",
  "docker.build_cache_unused_hours": "system:storageBuildCacheUnusedLabel",
  "docker.dedicated_daemon_acknowledged": "system:storageDedicatedDaemon",
  "docker.unused_images_enabled": "system:storageUnusedDockerImages",
  "docker.unused_images_hours": "system:storageUnusedImagesHoursLabel",
  "temporary_artifacts.enabled": "system:storageCleanStaleTemporaryArtifacts",
  "go_cache.allow_cleanup_while_busy": "system:storageGoCacheAllowBusyLabel",
  "go_cache.enabled": "system:storageManagedGoCache",
  "go_cache.max_bytes": "chat:holdGoCacheMax",
  "kandev_containers.enabled": "system:storageKandevContainers",
  "workspaces.dependency_cleanup_enabled": "system:storageWorkspaceDependencies",
  "workspaces.enabled": "common:workspaces",
  confirm_dedicated_docker: "system:storageAcknowledgeDaemon",
  adopt_go_cache: "system:storageAdoptCache",
};

function managedNames(hold: AssistantHold, t: (key: string) => string) {
  const [target, ...fields] = hold.affected;
  const labels = fields.map(({ kind, id, name }) => {
    if (kind === "restart_required") return t("system:featureToggleRequiresRestart");
    const label = MANAGED_FIELDS[id] ? t(MANAGED_FIELDS[id]) : id;
    if (id === "override" && name === "null") return t("system:featureToggleUseDefault");
    if (id === "enabled") return switchLabel(t, name === "true");
    if (target.kind !== "storage_maintenance" && id !== "override") return label;
    if (name === "true" || name === "false") {
      const summary = [label, switchLabel(t, name === "true")];
      if (id === "go_cache.allow_cleanup_while_busy" && name === "true") {
        summary.push(t("system:storageGoCacheBusyWarning"));
      }
      return summary.join(" ");
    }
    return [label, name].join(" ") + (id.endsWith("_bytes") ? " B" : "");
  });
  if (target.kind !== "storage_maintenance") labels.unshift(target.name || target.id);
  return labels.join(", ");
}

function integrationNames(hold: AssistantHold, t: (key: string) => string) {
  if (hold.affected[0]?.kind !== "column_automation") return specializedNames(hold, t);
  const [automation, workflow, step, label] = hold.affected;
  return [
    automation.name,
    workflow?.name,
    step?.name,
    t("kanban:columnLabel") + " " + label?.name,
  ].join(" · ");
}
