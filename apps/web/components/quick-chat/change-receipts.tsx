"use client";

import { useEffect, useState } from "react";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconLoader2,
} from "@tabler/icons-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { profileFieldLabels } from "@/components/assistant-holds/hold-action-name";
import { useConversationReceipts } from "@/hooks/domains/workspace/use-conversation-receipts";
import { useAppStore } from "@/components/state-provider";
import {
  useUndoWorkspaceChange,
  type UndoFeedback,
} from "@/hooks/domains/workspace/use-undo-workspace-change";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

/** Receipts beyond this count stay in the workspace history, not the chat. */
const VISIBLE_RECEIPTS = 3;
const METADATA_EDIT = "settings.metadata";
const NOTIFICATION_EDIT = "notification.name";
const PREFERENCE_EDIT = "user_settings.update";
const SET_EDIT = "repository_set.update";
const PROFILE_EDIT = "agent_profile.update";
const WORKSPACE_EDIT = "workspace.defaults";
const EDIT_KINDS = new Set<WorkspaceChange["kind"]>([
  "task.update",
  METADATA_EDIT,
  PROFILE_EDIT,
  SET_EDIT,
  WORKSPACE_EDIT,
  "workflow.update",
]);
/** After this long, an applying change is reported as waiting for the next reply. */
const APPLY_ACK_TIMEOUT_MS = 30_000;
const EMPTY: WorkspaceChange[] = [];

function stepName(change: WorkspaceChange): string {
  const after = change.after as { name?: unknown } | null;
  return typeof after?.name === "string" ? after.name : "";
}

function snapshotText(snapshot: unknown, field: string): string {
  const value = (snapshot as Record<string, unknown> | null)?.[field];
  return typeof value === "string" ? value : "";
}

function useRepositoryBaseLabel() {
  const { t } = useTranslation();
  return (snapshot: unknown) => {
    const base = snapshot as {
      target?: { target_repository: { path: string }; target_branch: string };
      manual?: boolean;
      selection?: { source: string };
      base_branch?: string;
    };
    if (base?.target) return `${base.target.target_repository.path}:${base.target.target_branch}`;
    const branch = base?.base_branch || t("task:baseBranchNotSet");
    if (base?.manual) return `${branch} (${t("task:manual")})`;
    if (base?.selection?.source === "inherited")
      return `${branch} (${t("settings:mcpInheritedBadge")})`;
    if (base?.selection?.source === "repository_default")
      return `${branch} (${t("common:defaultBadge")})`;
    return branch;
  };
}

function describeSettingsChange(change: WorkspaceChange, t: TFunction<"chat">, emptyValue: string) {
  if (change.kind === "github.presets") return t("changeReceiptGitHubPresets");
  if (change.kind === NOTIFICATION_EDIT) return t("changeReceiptNotification");
  if (change.kind === METADATA_EDIT)
    return snapshotText(change.after, "kind") === "editor"
      ? t("changeReceiptEditor")
      : t("changeReceiptUtility");
  if (change.kind === PREFERENCE_EDIT) return t("changeReceiptPreferences");
  if (change.kind === SET_EDIT)
    return t("changeReceiptSetUpdated", { name: snapshotText(change.after, "set_name") });
  if (change.kind === "integration.default") {
    const from = snapshotText(change.before, "value") || emptyValue;
    const to = snapshotText(change.after, "value") || emptyValue;
    switch (snapshotText(change.after, "kind")) {
      case "jira_settings":
        return t("changeReceiptJiraProject", { from, to });
      case "linear_settings":
        return t("changeReceiptLinearTeam", { from, to });
      case "sentry_instance":
        return t("changeReceiptSentryName", { from, to });
    }
  }
  return undefined;
}

function describeAgentChange(change: WorkspaceChange, t: TFunction<"chat">) {
  if (change.kind === "agent.supports_mcp") {
    const enabled = (change.after as { supports_mcp?: boolean } | null)?.supports_mcp;
    return t(enabled ? "changeReceiptAgentSupportOn" : "changeReceiptAgentSupportOff", {
      name: snapshotText(change.after, "agent_name"),
    });
  }
  if (change.kind === "agent_profile_mcp.enabled") {
    const enabled = (change.after as { enabled?: boolean } | null)?.enabled;
    return t(enabled ? "changeReceiptMCPEnabled" : "changeReceiptMCPDisabled", {
      name: snapshotText(change.after, "profile_name"),
    });
  }
  if (change.kind === PROFILE_EDIT) {
    return t("changeReceiptAgentProfile", { name: snapshotText(change.after, "profile_name") });
  }
  return undefined;
}

function describeContentChange(change: WorkspaceChange, t: TFunction<"chat">) {
  const title = snapshotText(change.after, "title");
  const created = (change.after as { created?: boolean } | null)?.created === true;
  switch (change.kind) {
    case "canvas.state":
      return t("changeReceiptCanvasState", { title });
    case "task_review.publish":
      return t("changeReceiptReviewPublished", {
        title,
        total: (change.after as { finding_count: number }).finding_count,
      });
    case "task_plan.write":
      return t(created ? "changeReceiptPlanCreated" : "changeReceiptPlanUpdated", { title });
    case "walkthrough.write":
      return t(created ? "changeReceiptWalkthroughCreated" : "changeReceiptWalkthroughUpdated", {
        title,
      });
    case "task_document.write":
      return t(created ? "changeReceiptDocumentCreated" : "changeReceiptDocumentUpdated", {
        title,
      });
    default:
      return undefined;
  }
}

function describeTaskChange(change: WorkspaceChange, t: TFunction<"chat">) {
  if (change.kind === "task.dependency") {
    const after = change.after as { present: boolean };
    return t(after.present ? "changeReceiptDependencyAdded" : "changeReceiptDependencyRemoved", {
      task: snapshotText(change.after, "task_title"),
      predecessor: snapshotText(change.after, "predecessor_title"),
    });
  }
  if (change.kind === "task.update") {
    const task = snapshotText(change.after, "task_title");
    const after = change.after as { launch_prompt_changed?: boolean } | null;
    return after?.launch_prompt_changed
      ? t("changeReceiptLaunchUpdated", { task })
      : t("changeReceiptTaskUpdated", { task });
  }
  if (change.kind === "task.stage") {
    return t("changeReceiptTaskStage", {
      task: snapshotText(change.after, "task_title"),
      from: snapshotText(change.before, "step_name") || snapshotText(change.before, "step_id"),
      to: snapshotText(change.after, "step_name"),
    });
  }
  if (change.kind === "task.workflow") {
    return t("changeReceiptTaskWorkflow", {
      task: snapshotText(change.after, "task_title"),
      workflow: snapshotText(change.after, "workflow_name"),
    });
  }
  return describeContentChange(change, t);
}

/** One-line localized summary of a journaled change. */
export function useReceiptSummary(change: WorkspaceChange): string {
  const { t } = useTranslation("chat");
  const { t: tTask } = useTranslation("task");
  const baseLabel = useRepositoryBaseLabel();
  if (change.kind === "task_repository.base") {
    return t("changeReceiptRepositoryBase", {
      name: snapshotText(change.after, "repository_name"),
      from: baseLabel(change.before),
      to: baseLabel(change.after),
    });
  }
  const settingsSummary = describeSettingsChange(change, t, tTask("none"));
  if (settingsSummary !== undefined) return settingsSummary;
  if (change.kind === "workflow.update") {
    return t("changeReceiptWorkflowUpdated", { name: snapshotText(change.after, "workflow_name") });
  }
  if (change.kind === "workflow_step.create") {
    return t("changeReceiptStepCreated", { name: stepName(change) });
  }
  const agentSummary = describeAgentChange(change, t);
  if (agentSummary !== undefined) return agentSummary;
  const taskSummary = describeTaskChange(change, t);
  if (taskSummary !== undefined) return taskSummary;
  if (change.kind === WORKSPACE_EDIT) {
    const workspace = snapshotText(change.after, "workspace_name");
    if (!isAgentOnlyEdit(change.after)) return t("changeReceiptWorkspaceUpdated", { workspace });
    const agent = workspaceValue(change.after, "default_agent_profile_id");
    return agent
      ? t("changeReceiptDefaultAgent", { workspace, agent })
      : t("changeReceiptDefaultAgentCleared", { workspace });
  }
  if (change.kind === "workflow_step.update") {
    return t("changeReceiptStepUpdated", { name: stepName(change) });
  }
  return t("changeReceiptStepReordered");
}

function isAgentOnlyEdit(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object") return false;
  return (
    "default_agent_profile_id" in snapshot &&
    ![
      "name",
      "description",
      "default_executor_id",
      "default_environment_id",
      "default_config_agent_profile_id",
    ].some((field) => field in snapshot)
  );
}

function workspaceValue(snapshot: unknown, field: string) {
  const value = snapshotText(snapshot, field);
  if (!field.endsWith("_id")) return value;
  return snapshotText(snapshot, field.replace(/_id$/, "_name")) || value;
}

function useEditLabels(kind: WorkspaceChange["kind"]): Record<string, string> {
  const { t } = useTranslation();
  const description = t("task:description");
  if (kind === WORKSPACE_EDIT)
    return {
      name: t("workspaces:workspaceName"),
      description,
      default_agent_profile_id: t("workspaces:defaultAgentProfile"),
      default_config_agent_profile_id: t("chat:changeReceiptConfigAgent"),
      default_environment_id: t("chat:changeReceiptEnvironment"),
      default_executor_id: t("workspaces:defaultExecutor"),
    };
  if (kind === METADATA_EDIT) return { name: t("settings:name"), description };
  if (kind === SET_EDIT) return { name: t("workspaces:repositorySetsNameLabel"), description };
  if (kind === "workflow.update")
    return {
      name: t("workflows:workflowName"),
      description,
      prompt: t("workflows:workflowPrompt"),
      agent_profile_id: t("workflows:agentProfile"),
    };
  if (kind === PROFILE_EDIT) return profileFieldLabels(t);
  return {
    title: t("common:title"),
    description,
    priority: t("task:priority"),
    state: t("common:status"),
  };
}

function EditDetails({ change }: { change: WorkspaceChange }) {
  const { t } = useTranslation();
  const profile = change.kind === PROFILE_EDIT;
  const labels = useEditLabels(change.kind);
  function display(snapshot: unknown, field: string) {
    if (change.kind === WORKSPACE_EDIT) return workspaceValue(snapshot, field);
    if (!profile) return snapshotText(snapshot, field);
    const value = (snapshot as { fields?: Record<string, unknown> } | null)?.fields?.[field];
    if (typeof value === "boolean")
      return value ? t("settings:builtinMcp.choices.on") : t("settings:builtinMcp.choices.off");
    return typeof value === "string" ? value : "";
  }
  return (
    <dl className="max-h-28 overflow-y-auto pl-6 text-xs text-muted-foreground">
      {Object.entries(labels).map(([field, label]) => {
        let before = display(change.before, field);
        let after = display(change.after, field);
        if (change.kind === WORKSPACE_EDIT && before === after) {
          before = snapshotText(change.before, field);
          after = snapshotText(change.after, field);
        }
        if (before === after) return null;
        const emptyValue = t("task:none");
        return (
          <div key={field} className="flex min-w-0 gap-2 py-0.5">
            <dt className="shrink-0">{label}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words">
              {before || emptyValue} → {after || emptyValue}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function BlockingChange({ change }: { change: WorkspaceChange }) {
  const summary = useReceiptSummary(change);
  return <span className="block break-words">{summary}</span>;
}

type ApplyState = "applying" | "late" | "failed" | "effective" | null;
const APPLY_MESSAGE = {
  applying: "changeReceiptApplying",
  effective: "changeReceiptApplied",
  late: "changeReceiptAppliesNextReply",
  failed: "changeReceiptApplyFailed",
} as const;

function receiptIcon(state: ApplyState) {
  if (state === "failed") return IconAlertTriangle;
  return state === "applying" || state === "late" ? IconLoader2 : IconCheck;
}

/** Whether running sessions are still picking up the change. */
function useApplyState(change: WorkspaceChange): ApplyState {
  const result = useAppStore((state) => state.workspaceChanges.applicationResults[change.id]);
  const applying = change.applying === true && change.status === "applied" && !result;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!applying) return;
    const timer = window.setTimeout(() => setLate(true), APPLY_ACK_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [applying]);
  if (change.status === "undone") return null;
  if (change.apply_effective) return "effective";
  if (result) return result;
  if (change.apply_failed) return "failed";
  if (!applying) return null;
  return late ? "late" : "applying";
}

const FEEDBACK_KEYS: Record<Exclude<UndoFeedback, null>, string> = {
  conflict: "changeReceiptConflict",
  "conflict-external": "changeReceiptConflictExternal",
  forbidden: "changeReceiptForbidden",
  failed: "changeReceiptFailed",
};

function useCanUndo(change: WorkspaceChange) {
  const { mode, user } = useAppStore((state) => state.auth);
  const userId = mode === "disabled" ? "default-user" : user?.id;
  if (change.kind === PREFERENCE_EDIT) return change.resource_id === "preferences:" + userId;
  if (change.kind === NOTIFICATION_EDIT)
    return mode === "disabled" || change.actor_user_id === userId;
  return true;
}

/** One reversible change with its Undo; `onChange` receives the undone change. */
export function ChangeReceipt({
  change,
  onChange,
}: {
  change: WorkspaceChange;
  onChange?: (change: WorkspaceChange) => void;
}) {
  const { t } = useTranslation("chat");
  const summary = useReceiptSummary(change);
  const { undo, pending, feedback, blocking } = useUndoWorkspaceChange(change, onChange);
  const canUndo = useCanUndo(change);
  const undone = change.status === "undone";
  const applyState = useApplyState(change);
  const StatusIcon = receiptIcon(applyState);
  return (
    <li
      className="flex flex-col gap-0.5 py-1"
      data-testid="change-receipt"
      data-status={change.status}
      data-applying={applyState ?? undefined}
    >
      <div className="flex items-start gap-2 text-sm">
        <StatusIcon
          aria-hidden
          className={
            applyState === "applying"
              ? "mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
              : "mt-0.5 size-4 shrink-0 text-muted-foreground"
          }
        />
        <span
          className={
            undone
              ? "line-clamp-2 min-w-0 flex-1 break-words text-muted-foreground line-through"
              : "line-clamp-2 min-w-0 flex-1 break-words"
          }
        >
          {summary}
        </span>
        {undone ? (
          <span className="-rotate-3 rounded-sm border-2 border-stamp px-1.5 text-xs font-semibold text-stamp">
            {t("changeReceiptUndone")}
          </span>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 cursor-pointer gap-1 px-2 max-md:min-h-11 pointer-coarse:min-h-11"
            disabled={pending || !canUndo}
            onClick={() => void undo()}
          >
            <IconArrowBackUp aria-hidden className="size-4" />
            {pending ? t("changeReceiptUndoing") : t("changeReceiptUndo")}
          </Button>
        )}
      </div>
      {EDIT_KINDS.has(change.kind) && !undone && <EditDetails change={change} />}
      {applyState ? (
        <p role="status" className="pl-6 text-xs text-muted-foreground">
          {t(APPLY_MESSAGE[applyState])}
        </p>
      ) : null}
      {feedback ? (
        <p role="status" className="pl-6 text-xs text-destructive">
          {t(FEEDBACK_KEYS[feedback])}
          {blocking && <BlockingChange change={blocking} />}
        </p>
      ) : null}
    </li>
  );
}

/** Reversible changes this conversation made, folded behind one disclosure per session. */
export function ChangeReceipts({
  sessionId,
  workspaceId,
}: {
  sessionId: string;
  workspaceId?: string;
}) {
  const activeWorkspace = useAppStore((state) => state.workspaces.activeId);
  useConversationReceipts(workspaceId ?? activeWorkspace, sessionId, VISIBLE_RECEIPTS);
  const { t } = useTranslation("chat");
  const changes = useAppStore((state) => state.workspaceChanges.bySession[sessionId] ?? EMPTY);
  const [expandedBySession, setExpandedBySession] = useState<Record<string, boolean>>({});
  if (changes.length === 0) return null;
  const visible = changes.slice(-VISIBLE_RECEIPTS);
  const expanded = expandedBySession[sessionId] === true;
  const Chevron = expanded ? IconChevronDown : IconChevronRight;
  return (
    <section
      aria-label={t("changeReceiptLabel")}
      className="border-b border-border/70 px-3 py-1"
      data-testid="change-receipts"
    >
      <button
        type="button"
        aria-expanded={expanded}
        data-testid="change-receipts-toggle"
        onClick={() => setExpandedBySession((current) => ({ ...current, [sessionId]: !expanded }))}
        className="flex min-h-7 w-full cursor-pointer items-center gap-1.5 rounded-sm py-0.5 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 pointer-coarse:min-h-11"
      >
        <Chevron className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{t("recentChangesCount", { count: visible.length })}</span>
      </button>
      {expanded && (
        <ul className="mt-1 space-y-0.5">
          {visible.map((change) => (
            <ChangeReceipt key={change.id} change={change} />
          ))}
        </ul>
      )}
    </section>
  );
}
