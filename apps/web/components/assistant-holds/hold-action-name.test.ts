import { expect, it } from "vitest";
import type { AssistantHold } from "@/lib/types/assistant-hold";
import { holdActionName, holdAffectedNames } from "./hold-action-name";

const updateSettings = "mcp.update_settings";

it("localizes executor changes while keeping names and plugin IDs as data", () => {
  const hold = {
    action: "mcp.update_executor_profile",
    affected: [
      { kind: "executor_profile", id: "p", name: "Builder" },
      { kind: "executor_field", id: "prepare_script" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("chat:holdActionUpdateExecutorProfile");
  expect(holdAffectedNames(hold, t)).toBe("Builder, executors:prepareScript");
  const settings = { ...hold, action: updateSettings };
  expect(holdActionName(settings, t)).toBe("chat:holdActionUpdateExecutorProfile");
  const executor = {
    ...settings,
    affected: [
      { kind: "executor", id: "e1", name: "Local" },
      { kind: "executor_field", id: "owner_user_id" },
    ],
  };
  expect(holdActionName(executor, t)).toBe("chat:holdActionUpdateExecutor");
  expect(holdAffectedNames(executor, t)).toBe("Local, executors:ownershipExecutor");
  executor.affected[1].name = "shared";
  expect(holdAffectedNames(executor, t)).toBe(
    "Local, executors:ownershipExecutor executors:ownershipShared",
  );
  executor.affected[1].name = "private";
  expect(holdAffectedNames(executor, t)).toBe(
    "Local, executors:ownershipExecutor workspaces:teamAccess.visibilityPrivate",
  );
  const plugin = {
    ...hold,
    action: "mcp.invoke_plugin_tool",
    affected: [{ kind: "plugin_tool", id: "deploy/publish" }],
  };
  expect(holdActionName(plugin, t)).toBe("chat:holdActionRunPluginTool");
  expect(holdAffectedNames(plugin, t)).toBe("deploy/publish");
});

it("identifies replacements and removals through both MCP settings tools", () => {
  const t = (key: string) => key;
  for (const action of [updateSettings, "mcp.update_mcp_config"]) {
    const hold = {
      action,
      affected: [
        { kind: "agent_profile_mcp", id: "p", name: "Builder" },
        { kind: "mcp_enabled", id: "off" },
        { kind: "mcp_remove", id: "old" },
        { kind: "mcp_set", id: "reports" },
      ],
    } as AssistantHold;
    expect(holdActionName(hold, t)).toBe("chat:holdMCPReplace");
    expect(holdAffectedNames(hold, t)).toBe(
      "Builder, settings:mcpDisabled, chat:holdMCPRemove old, chat:holdMCPSet reports",
    );
  }
});

it("names every part of a mixed profile request through both tools", () => {
  const t = (key: string) => key;
  for (const action of [updateSettings, "mcp.update_agent_profile"]) {
    const hold = {
      action,
      affected: [
        { kind: "agent_profile", id: "p", name: "Builder" },
        { kind: "profile_field", id: "model" },
        { kind: "profile_field", id: "command_prefix" },
      ],
    } as AssistantHold;
    expect(holdActionName(hold, t)).toBe("agents:editProfile");
    expect(holdAffectedNames(hold, t)).toBe("Builder, agents:model, agents:commandPrefix");
  }
});

it("distinguishes clearing an agent path from setting one without showing the path", () => {
  const t = (key: string) => key;
  for (const action of ["mcp.update_agent", updateSettings]) {
    const hold = {
      action,
      affected: [{ kind: "agent", id: "a", name: "Builder" }],
    } as AssistantHold;
    expect(holdActionName(hold, t)).toBe("chat:holdAgentPathSet");
    const clear = {
      ...hold,
      affected: [...hold.affected, { kind: "clear_path", id: "mcp_config_path" }],
    };
    expect(holdActionName(clear, t)).toBe("chat:holdAgentPathClear");
    expect(holdAffectedNames(clear, t)).toBe("Builder");
  }
});

it("keeps source identities visible alongside labels and distinguishes both branches", () => {
  const hold = {
    action: "mcp.add_workspace_sources",
    affected: [
      { kind: "folder", id: "/docs/internal", name: "Manuals" },
      { kind: "repository", id: "repo-a", name: "App" },
      { kind: "base_branch", id: "main" },
      { kind: "checkout_branch", id: "feature/docs" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("chat:holdSources");
  expect(holdAffectedNames(hold, t)).toBe(
    "Manuals (/docs/internal), App (repo-a), task:baseBranch main, task:branch feature/docs",
  );
});

it("distinguishes review actions and preserves the order of same-number fork links", () => {
  const t = (key: string) => key;
  const task = { kind: "task", id: "t", name: "Delivery" };
  const current = { kind: "review_old", id: "fork", name: "GitHub #7 (fork)" };
  const next = { kind: "review_link", id: "upstream", name: "GitHub #7 (upstream)" };
  const hold = {
    action: "mcp.manage_task_change_request",
    affected: [task, current, next],
  } as AssistantHold;
  expect(holdActionName(hold, t)).toBe("chat:holdReviewReplace");
  expect(holdAffectedNames(hold, t)).toBe(
    "Delivery, chat:holdReviewCurrent GitHub #7 (fork), chat:holdReviewNew GitHub #7 (upstream)",
  );
  expect(holdActionName({ ...hold, affected: [task, next] }, t)).toBe("chat:holdReviewLink");
  expect(
    holdActionName({ ...hold, affected: [task, { ...current, kind: "review_unlink" }] }, t),
  ).toBe("chat:holdReviewUnlink");
});

it("describes shared prompt renames and hidden content edits through either tool", () => {
  const t = (key: string) => key;
  const hold = {
    action: "mcp.update_settings",
    affected: [
      { kind: "shared_prompt", id: "p", name: "Before" },
      { kind: "prompt_name", id: "After" },
      { kind: "prompt_content", id: "content" },
    ],
  } as AssistantHold;
  expect(holdActionName(hold, t)).toBe("chat:holdPromptEdit");
  expect(holdAffectedNames(hold, t)).toBe(
    "Before, chat:holdPromptName After, chat:holdPromptContent",
  );
  expect(holdActionName({ ...hold, action: "mcp.create_shared_prompt" }, t)).toBe(
    "chat:holdPromptCreate",
  );
});

it("distinguishes a disabled trigger from its enabled automation", () => {
  const hold = {
    action: "mcp.create_automation",
    affected: [
      { kind: "automation", name: "Daily", id: "ws" },
      { kind: "automation_state", id: "enabled" },
      { kind: "trigger_state", name: "webhook", id: "disabled" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("automations:newAutomation");
  expect(holdAffectedNames(hold, t)).toBe(
    "Daily, chat:holdAutomationOn, webhook chat:holdAutomationOff",
  );
  hold.action = updateSettings;
  hold.affected = [
    { kind: "automation_trigger", name: "Daily", id: "a" },
    { kind: "trigger", id: "t", name: "webhook" },
    { kind: "automation_field", id: "enabled", name: "enabled" },
  ];
  expect(holdActionName(hold, t)).toBe("chat:holdTriggerEdit");
  expect(holdAffectedNames(hold, t)).toBe("Daily, webhook t, chat:holdAutomationOn");
});

it("names PR cleanup actions, warns about deletion and identifies unlimited retries", () => {
  const hold = {
    action: updateSettings,
    affected: [
      { kind: "automation", name: "Daily", id: "a" },
      { kind: "automation_field", id: "pr_merged_action", name: "archive" },
      { kind: "automation_field", id: "pr_closed_action", name: "delete" },
      { kind: "automation_field", id: "retry_policy", name: "infinite" },
      { kind: "automation_field", id: "follow_up_prompt" },
      { kind: "automation_field", id: "pr_continuation_step_id" },
    ],
  } as AssistantHold;
  expect(holdAffectedNames(hold, (key) => key)).toBe(
    "Daily, automations:prMergedActionLabel automations:prEndActionArchive, " +
      "automations:prClosedActionLabel automations:prEndActionDelete automations:prEndActionDeleteWarning, " +
      "automations:retryTitle automations:retryInfiniteTitle, automations:followUpPromptLabel, automations:prContinuationStepLabel",
  );
});

it("shows the selected review and explicit off switches without prompt text", () => {
  const hold = {
    action: "mcp.update_task_change_request_automation",
    affected: [
      { kind: "review_automation", id: "t", name: "Ship release" },
      { kind: "review_target", id: "r", name: "GitLab !42 (platform/repo)" },
      { kind: "review_switch", id: "auto_merge_enabled", name: "disabled" },
      { kind: "review_prompt", id: "github", name: "GitHub" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("chat:holdReviewAutomation");
  expect(holdAffectedNames(hold, t)).toBe(
    "Ship release, GitLab !42 (platform/repo), github:autoMerge chat:holdAutomationOff, GitHub github:taskAutoFixPrompt",
  );
});

it("separates the workflow import selection from duplicate names", () => {
  const hold = {
    action: "mcp.import_workflow",
    affected: [
      { kind: "workflow_import", id: "ws", name: "Delivery" },
      { kind: "workflow_skip", id: "ws", name: "Existing" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("workflows:importWorkflowsTitle");
  expect(holdAffectedNames(hold, t)).toBe(
    "workflows:import Delivery, chat:holdWorkflowSkip Existing",
  );
});

it("labels repository scripts and secret bindings without displaying their contents", () => {
  const hold = {
    action: updateSettings,
    affected: [
      { kind: "repository_settings", id: "repo", name: "Delivery" },
      { kind: "repository_field", id: "setup_script", name: "private-script" },
      { kind: "repository_field", id: "secret_bindings", name: "private-secret" },
      { kind: "repository_field", id: "provider_name" },
      { kind: "repository_field", id: "provider_host" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("chat:holdRepositoryEdit");
  expect(holdAffectedNames(hold, t)).toBe(
    "Delivery, workspaces:setupScript, workspaces:environmentSecrets, chat:holdRepositoryProvider",
  );
});

it("keeps repository set members in order and omits private setting values", () => {
  const hold = {
    action: updateSettings,
    affected: [
      { kind: "repository_set", id: "set", name: "Delivery" },
      { kind: "repository_field", id: "repository_ids" },
      { kind: "set_member", id: "z", name: "Web" },
      { kind: "set_member", id: "a", name: "API" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("workspaces:repositorySetsEditTitle");
  expect(holdAffectedNames(hold, t)).toBe(
    "Delivery, workspaces:repositorySetsMembersLabel, Web, API",
  );
  hold.affected = [
    { kind: "repository_set", id: "set", name: "Delivery" },
    { kind: "repository_field", id: "repositories" },
    { kind: "set_member", id: "z", name: "Web" },
    { kind: "set_base_branch", id: "z", name: "release/v2" },
    { kind: "set_member", id: "a", name: "API" },
    { kind: "set_base_branch", id: "a" },
  ];
  expect(holdAffectedNames(hold, t)).toBe(
    "Delivery, workspaces:repositorySetsMembersLabel, Web, workspaces:repositorySetsBaseBranchLabel release/v2, " +
      "API, workspaces:repositorySetsBaseBranchLabel workspaces:repositorySetsTaskDefaultNoBranch",
  );
  hold.affected = [
    { kind: "environment", id: "env", name: "Build" },
    { kind: "repository_field", id: "dockerfile", name: "private-file" },
  ];
  expect(holdAffectedNames(hold, t)).toBe("Build, executors:dockerfile");
});

it("shows the watch provider, state and cleanup choice without exposing queries", () => {
  const hold = {
    action: updateSettings,
    affected: [
      { kind: "gitlab_review_watch", id: "watch" },
      { kind: "watch_field", id: "enabled", name: "enabled" },
      { kind: "watch_field", id: "cleanup_policy", name: "always" },
      { kind: "watch_field", id: "custom_query", name: "private" },
      { kind: "watch_field", id: "workflowStepId" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("github:editReviewWatch");
  expect(holdAffectedNames(hold, t)).toBe(
    "GitLab watch, chat:holdAutomationOn, gitlab:cleanupPolicy github:cleanupPolicyAlways, github:customQuery, common:step",
  );
});

it("shows GitHub access, scope and empty selections without showing preset data", () => {
  const hold = {
    action: updateSettings,
    affected: [
      { kind: "github_settings", id: "ws", name: "github.com" },
      { kind: "github_field", id: "task_git_credentials_mode", name: "executor" },
      { kind: "github_field", id: "repo_scope_repos", name: "acme/web" },
      { kind: "github_field", id: "repo_scope_orgs" },
      { kind: "github_field", id: "saved_presets", name: "private" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("chat:holdGitHubAccess");
  expect(holdAffectedNames(hold, t)).toBe(
    "github.com, github:taskGitAccess github:inheritExecutorGitCredentials, workspaces:repositories acme/web, github:organizations ∅, task:presets",
  );
});

it("limits managed previews to safe labels, switches, and maintenance quantities", () => {
  const t = (key: string) => key;
  const preview = (kind: string, id: string, name: string) =>
    holdAffectedNames(
      {
        action: updateSettings,
        affected: [
          { kind, id: "target" },
          { kind: "managed_field", id, name },
        ],
      } as AssistantHold,
      t,
    );
  expect(preview("notification_provider", "config", "private")).toBe("target, common:settings");
  expect(preview("utility_agent", "prompt", "private")).toBe(
    "target, settings:utilityAgentPromptTemplate",
  );
  expect(preview("runtime_flag", "override", "null")).toContain("system:featureToggleUseDefault");
  expect(preview("storage_maintenance", "go_cache.max_bytes", "1234")).toContain("1234 B");
  const busy = "go_cache.allow_cleanup_while_busy";
  expect(preview("storage_maintenance", busy, "true")).toContain(
    "system:storageGoCacheBusyWarning",
  );
  expect(preview("storage_maintenance", busy, "false")).toBe(
    "system:storageGoCacheAllowBusyLabel chat:holdAutomationOff",
  );
  expect(preview("storage_maintenance", "temporary_artifacts.enabled", "true")).toBe(
    "system:storageCleanStaleTemporaryArtifacts chat:holdAutomationOn",
  );
  expect(preview("editor", "enabled", "false")).toContain("chat:holdAutomationOff");
});

it("shows both forms of consent when deleting a task with unchecked local changes", () => {
  const hold = {
    action: "mcp.delete_task",
    affected: [
      { kind: "task", id: "task", name: "Billing" },
      { kind: "task_cleanup", id: "unverified" },
    ],
  } as AssistantHold;
  expect(holdAffectedNames(hold, (key) => key)).toBe(
    "Billing, task:discardWorktreeChanges, task:deleteUnverifiedWorkspaceOption",
  );
});

it("distinguishes the source and destination of a task transfer", () => {
  const hold = {
    action: "mcp.transfer_task",
    affected: [
      { kind: "task", id: "1", name: "Launch" },
      { kind: "workspace", id: "2", name: "Planning" },
      { kind: "workflow", id: "3", name: "Board" },
      { kind: "workflow_step", id: "4", name: "Work" },
      { kind: "workspace", id: "5", name: "Delivery" },
      { kind: "workflow", id: "6", name: "Release" },
      { kind: "workflow_step", id: "7", name: "Work" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("chat:holdTransfer");
  expect(holdAffectedNames(hold, t)).toBe(
    "Launch · Planning / Board / Work → Delivery / Release / Work",
  );
});

it("labels the release permissions without translating the reviewed origin", () => {
  const hold = {
    action: "mcp.publish_canvas",
    affected: [
      { kind: "canvas", id: "c", name: "Board" },
      { kind: "canvas_origin", id: "https://example.org" },
      { kind: "canvas_state", id: "shared_state" },
    ],
  } as AssistantHold;
  const t = (key: string) => key;
  expect(holdActionName(hold, t)).toBe("chat:holdPublishCanvas");
  expect(holdAffectedNames(hold, t)).toBe(
    "Board · canvases:permissionExternalOrigins https://example.org · canvases:permissionSharedState",
  );
});

it("identifies session actions without exposing internal session IDs", () => {
  const t = (key: string) => key;
  const task = { kind: "task", id: "t", name: "Release checks" };
  const stop = {
    action: "mcp.stop_task",
    affected: [
      task,
      { kind: "task_session", id: "private-id" },
      { kind: "task_session", id: "s", name: "QA" },
    ],
  } as AssistantHold;
  expect(holdActionName(stop, t)).toBe("chat:holdStopChild");
  expect(holdAffectedNames(stop, t)).toBe(
    "Release checks · executors:session 1 · executors:session QA",
  );
  const interrupt = { ...stop, action: "mcp.message_task", affected: [task, stop.affected[2]] };
  expect(holdActionName(interrupt, t)).toBe("chat:holdInterrupt");
  expect(holdAffectedNames(interrupt, t)).toBe("Release checks · executors:session QA");
  const spawn = {
    action: "mcp.spawn_session",
    affected: [task, { kind: "agent_profile", id: "p", name: "Reviewer" }],
  } as AssistantHold;
  expect(holdActionName(spawn, t)).toBe("chat:holdSpawn");
  expect(holdAffectedNames(spawn, t)).toBe("Release checks · chat:agentProfile Reviewer");
});
