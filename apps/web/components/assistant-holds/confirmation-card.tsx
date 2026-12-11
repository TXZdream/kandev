"use client";

import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import {
  useAssistantHold,
  useResolveAssistantHold,
} from "@/hooks/domains/assistant-holds/use-assistant-holds";
import type { AssistantHold, AssistantHoldStatus } from "@/lib/types/assistant-hold";

const OUTCOME_KEYS: Record<Exclude<AssistantHoldStatus, "held">, string> = {
  executing: "chat:holdExecuting",
  confirmed: "chat:holdConfirmed",
  failed: "chat:holdFailed",
  cancelled: "chat:holdCancelled",
};

/** Localized action names; unknown actions fall back to the backend summary. */
const ACTION_KEYS: Record<string, string> = {
  "mcp.delete_task": "chat:holdActionDeleteTask",
  "mcp.delete_workflow": "chat:holdActionDeleteWorkflow",
  "mcp.delete_workflow_step": "chat:holdActionDeleteWorkflowStep",
  "mcp.delete_agent_profile": "chat:holdActionDeleteAgentProfile",
  "mcp.delete_executor_profile": "chat:holdActionDeleteExecutorProfile",
  "mcp.delete_task_plan": "chat:holdActionDeleteTaskPlan",
};

function affectedNames(hold: AssistantHold): string {
  return hold.affected
    .map((item) => item.name || item.id)
    .filter(Boolean)
    .join(", ");
}

function HoldActions({ hold }: { hold: AssistantHold }) {
  const { t } = useTranslation();
  const { resolve, pending, failed } = useResolveAssistantHold(hold);
  return (
    <>
      <div className="mt-3 flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 cursor-pointer px-3 pointer-coarse:min-h-11 pointer-coarse:px-4"
          disabled={pending !== null}
          onClick={() => void resolve("cancel")}
        >
          {t("chat:holdCancel")}
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-8 cursor-pointer px-3 pointer-coarse:min-h-11 pointer-coarse:px-4"
          disabled={pending !== null}
          onClick={() => void resolve("confirm")}
          data-testid="hold-confirm"
        >
          {pending === "confirm" ? t("chat:holdExecuting") : t("chat:holdConfirm")}
        </Button>
      </div>
      {failed && (
        <p role="status" className="mt-2 text-xs text-destructive">
          {t("chat:holdResolveFailed")}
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
  const names = affectedNames(hold);
  const outcomeKey = hold.status === "held" ? null : OUTCOME_KEYS[hold.status];
  return (
    <section
      className={embedded ? "px-4 py-3" : "rounded-lg border border-border bg-card px-4 py-3"}
      aria-label={t("chat:holdLabel")}
      data-testid="confirmation-card"
      data-status={hold.status}
    >
      <p className="flex items-baseline gap-2 text-sm">
        <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-primary">
          {t("chat:holdKicker")}
        </span>
        <span className="min-w-0 font-medium">
          {ACTION_KEYS[hold.action] ? t(ACTION_KEYS[hold.action]) : hold.summary}
        </span>
      </p>
      {names && <p className="mt-1 text-sm text-muted-foreground">{names}</p>}
      {outcomeKey === null ? (
        <>
          <p className="mt-1 text-xs text-muted-foreground">{t("chat:holdIrreversible")}</p>
          <HoldActions hold={hold} />
        </>
      ) : (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {t(outcomeKey)}
          {hold.status === "failed" && hold.error ? `: ${hold.error}` : ""}
        </p>
      )}
    </section>
  );
}
