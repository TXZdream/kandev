"use client";

import { useTranslation } from "react-i18next";
import { IconAlertTriangle, IconCheck, IconLoader2, IconX } from "@tabler/icons-react";
import { toast } from "@/lib/toast/sonner";
import { Button } from "@kandev/ui/button";
import {
  useAssistantHold,
  useResolveAssistantHold,
} from "@/hooks/domains/assistant-holds/use-assistant-holds";
import type { AssistantHold, AssistantHoldStatus } from "@/lib/types/assistant-hold";
import {
  isAutomationHold,
  holdActionName,
  holdAffectedNames,
  reviewActionKey,
} from "./hold-action-name";

const OUTCOME_KEYS: Record<Exclude<AssistantHoldStatus, "held">, string> = {
  executing: "chat:holdExecuting",
  confirmed: "chat:holdConfirmed",
  failed: "chat:holdFailed",
  cancelled: "chat:holdCancelled",
};

const STATUS_ICONS: Record<AssistantHoldStatus, typeof IconAlertTriangle> = {
  held: IconAlertTriangle,
  executing: IconLoader2,
  confirmed: IconCheck,
  failed: IconAlertTriangle,
  cancelled: IconX,
};

function HoldActions({ hold }: { hold: AssistantHold }) {
  const { t } = useTranslation();
  const { resolve, pending, failure } = useResolveAssistantHold(hold);
  async function decide(decision: "confirm" | "cancel") {
    const result = await resolve(decision);
    if (result?.status === "failed")
      toast.warning(t(holdFailureKey(result) ?? "chat:holdActionFailed"));
  }
  return (
    <>
      <div className="mt-3 flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 cursor-pointer px-3 max-md:min-h-11 pointer-coarse:min-h-11 pointer-coarse:px-4"
          disabled={pending !== null}
          onClick={() => void decide("cancel")}
          data-testid="hold-cancel"
        >
          {t("chat:holdCancel")}
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="h-8 cursor-pointer px-3 max-md:min-h-11 pointer-coarse:min-h-11 pointer-coarse:px-4"
          disabled={pending !== null}
          onClick={() => void decide("confirm")}
          data-testid="hold-confirm"
        >
          {pending === "confirm" ? t("chat:holdExecuting") : t("chat:holdConfirm")}
        </Button>
      </div>
      {failure && (
        <p role="status" className="mt-2 text-xs text-destructive">
          {failure === "forbidden" ? t("chat:holdDecisionForbidden") : t("chat:holdResolveFailed")}
        </p>
      )}
    </>
  );
}

/**
 * An irreversible assistant action waiting for the user. It runs only after
 * Confirm, with exactly the arguments shown when it was held.
 */
export function ConfirmationCard({
  hold: initial,
  embedded = false,
}: {
  hold: AssistantHold;
  /** Drop the card frame when the card is a row of a framed list. */
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const hold = useAssistantHold(initial.id) ?? initial;
  const names = holdAffectedNames(hold, t);
  const failureKey = holdFailureKey(hold);
  const outcomeKey = hold.status === "held" ? null : OUTCOME_KEYS[hold.status];
  const StatusIcon = STATUS_ICONS[hold.status];
  return (
    <section
      className={embedded ? "px-4 py-3" : "rounded-lg border-2 border-ink-rule bg-card px-4 py-3"}
      aria-label={t("chat:holdLabel")}
      data-testid="confirmation-card"
      data-status={hold.status}
    >
      <p className="flex items-center gap-2 text-sm">
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold uppercase tracking-wide text-primary">
          <StatusIcon
            aria-hidden="true"
            className={
              hold.status === "executing"
                ? "size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                : "size-3.5 shrink-0"
            }
          />
          {t("chat:holdKicker")}
        </span>
        <span className="min-w-0 font-medium">{holdActionName(hold, t)}</span>
      </p>
      {names && <p className="mt-1 break-words text-sm text-muted-foreground">{names}</p>}
      {outcomeKey === null ? (
        <>
          <p className="mt-1 text-xs text-muted-foreground">{t(impactKey(hold))}</p>
          <HoldActions hold={hold} />
        </>
      ) : (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {hold.status === "failed" && failureKey ? t(failureKey) : t(outcomeKey)}
          {hold.status === "failed" && hold.error && !failureKey ? `: ${hold.error}` : ""}
        </p>
      )}
    </section>
  );
}

const RESOURCE_EFFECTS: Record<string, string> = {
  utility_agent: "chat:holdUtilityEffects",
  editor: "chat:holdEditorEffects",
  notification_provider: "chat:holdNotificationEffects",
  storage_maintenance: "chat:holdMaintenanceEffects",
  runtime_flag: "chat:holdRuntimeEffects",
  github_settings: "chat:holdGitHubEffects",
  repository_settings: "chat:holdRepositoryEffects",
  environment: "chat:holdEnvironmentEffects",
  repository_script: "chat:holdScriptEffects",
  review_automation: "chat:holdReviewAutomationEffects",
  shared_prompt: "chat:holdPromptEffects",
};

const ACTION_EFFECTS: Record<string, string> = {
  "mcp.link_column_automation": "kanban:columnManualOnly",
  "mcp.message_task": "chat:holdInterruptEffects",
  "mcp.stop_task": "chat:holdStopChildEffects",
  "mcp.spawn_session": "chat:holdSpawnEffects",
  "mcp.create_canvas": "chat:holdCreateCanvasEffects",
  "mcp.publish_canvas": "chat:holdPublishCanvasEffects",
  "mcp.transfer_task": "chat:holdTransferEffects",
};

function impactKey(hold: AssistantHold) {
  if (ACTION_EFFECTS[hold.action]) return ACTION_EFFECTS[hold.action];
  const kind = hold.affected[0]?.kind;
  if (kind?.endsWith("_watch")) return "chat:holdWatchEffects";
  if (RESOURCE_EFFECTS[kind]) return RESOURCE_EFFECTS[kind];
  if (kind === "repository_set")
    return hold.affected.some((item) => item.kind === "set_base_branch")
      ? "chat:holdSetBranchEffects"
      : "chat:holdSetEffects";
  if (hold.action === "mcp.import_workflow") return "chat:holdWorkflowImportEffects";
  if (isAutomationHold(hold)) return "chat:holdAutomationEffects";
  if (reviewActionKey(hold)) return "chat:holdReviewEffects";
  const { action } = hold;
  if (action === "mcp.archive_task") return "chat:holdArchiveEffects";
  if (action === "mcp.add_branch_to_task" || action === "mcp.add_workspace_sources")
    return "chat:holdSourceEffects";
  return "chat:holdIrreversible";
}

function holdFailureKey(hold: AssistantHold) {
  if (hold.action === "mcp.message_task") return "chat:holdInterruptFailed";
  if (hold.action === "mcp.stop_task") return "chat:holdStopChildFailed";
  if (hold.action === "mcp.spawn_session") return "chat:holdSpawnFailed";
  if (hold.action === "mcp.transfer_task") return "chat:holdTransferFailed";
  if (hold.affected[0]?.kind === "review_automation") return "chat:holdReviewAutomationFailed";
  return reviewActionKey(hold) ? "chat:holdReviewFailed" : null;
}
