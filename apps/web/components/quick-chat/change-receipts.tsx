"use client";

import { IconArrowBackUp, IconCheck } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { useAppStore } from "@/components/state-provider";
import {
  useUndoWorkspaceChange,
  type UndoFeedback,
} from "@/hooks/domains/workspace/use-undo-workspace-change";
import type { WorkspaceChange } from "@/lib/types/workspace-change";

/** Receipts beyond this count stay in the workspace history, not the chat. */
const VISIBLE_RECEIPTS = 3;
const EMPTY: WorkspaceChange[] = [];

function stepName(change: WorkspaceChange): string {
  const after = change.after as { name?: unknown } | null;
  return typeof after?.name === "string" ? after.name : "";
}

function snapshotText(snapshot: unknown, field: string): string {
  const value = (snapshot as Record<string, unknown> | null)?.[field];
  return typeof value === "string" ? value : "";
}

/** One-line localized summary of a journaled change. */
export function useReceiptSummary(change: WorkspaceChange): string {
  const { t } = useTranslation("chat");
  if (change.kind === "workflow_step.create") {
    return t("changeReceiptStepCreated", { name: stepName(change) });
  }
  if (change.kind === "task.workflow") {
    return t("changeReceiptTaskWorkflow", {
      task: snapshotText(change.after, "task_title"),
      workflow: snapshotText(change.after, "workflow_name"),
    });
  }
  if (change.kind === "workspace.defaults") {
    const agent = snapshotText(change.after, "default_agent_profile_name");
    const workspace = snapshotText(change.after, "workspace_name");
    return agent
      ? t("changeReceiptDefaultAgent", { workspace, agent })
      : t("changeReceiptDefaultAgentCleared", { workspace });
  }
  if (change.kind === "workflow_step.update") {
    return t("changeReceiptStepUpdated", { name: stepName(change) });
  }
  return t("changeReceiptStepReordered");
}

const FEEDBACK_KEYS: Record<Exclude<UndoFeedback, null>, string> = {
  conflict: "changeReceiptConflict",
  "conflict-external": "changeReceiptConflictExternal",
  failed: "changeReceiptFailed",
};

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
  const { undo, pending, feedback } = useUndoWorkspaceChange(change, onChange);
  const undone = change.status === "undone";
  return (
    <li
      className="flex flex-col gap-0.5 py-1"
      data-testid="change-receipt"
      data-status={change.status}
    >
      <div className="flex items-start gap-2 text-sm">
        <IconCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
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
          <span className="shrink-0 text-xs text-muted-foreground">{t("changeReceiptUndone")}</span>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 cursor-pointer gap-1 px-2 pointer-coarse:min-h-11"
            disabled={pending}
            onClick={() => void undo()}
          >
            <IconArrowBackUp aria-hidden className="size-4" />
            {pending ? t("changeReceiptUndoing") : t("changeReceiptUndo")}
          </Button>
        )}
      </div>
      {feedback ? (
        <p role="status" className="pl-6 text-xs text-destructive">
          {t(FEEDBACK_KEYS[feedback])}
        </p>
      ) : null}
    </li>
  );
}

/** Reversible changes this conversation made, each with its own Undo. */
export function ChangeReceipts({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation("chat");
  const changes = useAppStore((state) => state.workspaceChanges.bySession[sessionId] ?? EMPTY);
  if (changes.length === 0) return null;
  return (
    <section aria-label={t("changeReceiptLabel")} className="border-t border-border px-3 py-1">
      <ul>
        {changes.slice(-VISIBLE_RECEIPTS).map((change) => (
          <ChangeReceipt key={change.id} change={change} />
        ))}
      </ul>
    </section>
  );
}
