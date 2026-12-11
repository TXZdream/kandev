"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { Input } from "@kandev/ui/input";
import { useAppStore } from "@/components/state-provider";
import { ChangeReceipt } from "@/components/quick-chat/change-receipts";
import { createWorkflowStep } from "@/lib/api/domains/workflow-api";
import { boardWorkflowForStep } from "@/lib/in-place-config/board-workflow";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { InPlaceSheet } from "./in-place-sheet";

/** Edits a board workflow's stages over the board, with a receipt and undo per change. */
export function WorkflowStagesOverlay({
  stepId,
  open,
  onClose,
}: {
  stepId: string;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("kanban");
  const kanban = useAppStore((state) => state.kanban);
  const kanbanMulti = useAppStore((state) => state.kanbanMulti);
  const workflows = useAppStore((state) => state.workflows);
  const workflow = useMemo(
    () => boardWorkflowForStep({ kanban, kanbanMulti, workflows }, stepId),
    [kanban, kanbanMulti, workflows, stepId],
  );
  const [changes, setChanges] = useState<WorkspaceChange[]>([]);
  const replaceChange = (next: WorkspaceChange) =>
    setChanges((list) => list.map((item) => (item.id === next.id ? next : item)));

  return (
    <InPlaceSheet
      open={open}
      onClose={onClose}
      title={t("inPlaceWorkflowTitle", { name: workflow?.name ?? "" })}
      testId="workflow-stages-overlay"
    >
      {workflow && (
        <div className="flex flex-col gap-4 p-2">
          <ol className="flex flex-col gap-1 text-sm" data-testid="workflow-stages-list">
            {workflow.steps.map((step, index) => (
              <li key={step.id} className="flex items-center gap-2">
                <span className="w-5 text-right text-xs tabular-nums text-muted-foreground">
                  {index + 1}
                </span>
                <span className="min-w-0 truncate">{step.title}</span>
              </li>
            ))}
          </ol>
          <AddStageForm
            workflowId={workflow.workflowId}
            position={workflow.steps.length}
            onApplied={(change) => setChanges((list) => [...list, change])}
          />
          {changes.length > 0 && (
            <ul className="border-t border-border pt-2" aria-label={t("inPlaceChanges")}>
              {changes.map((change) => (
                <ChangeReceipt key={change.id} change={change} onChange={replaceChange} />
              ))}
            </ul>
          )}
        </div>
      )}
    </InPlaceSheet>
  );
}

function AddStageForm({
  workflowId,
  position,
  onApplied,
}: {
  workflowId: string;
  position: number;
  onApplied: (change: WorkspaceChange) => void;
}) {
  const { t } = useTranslation("kanban");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || pending) return;
    setPending(true);
    setFailed(false);
    try {
      const step = await createWorkflowStep({ workflow_id: workflowId, name: trimmed, position });
      setName("");
      if (step.change) onApplied(step.change);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };

  return (
    <form className="flex flex-col gap-2" onSubmit={(event) => void submit(event)}>
      <label className="text-xs font-medium text-muted-foreground" htmlFor="in-place-stage-name">
        {t("inPlaceAddStage")}
      </label>
      <Input
        id="in-place-stage-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={t("inPlaceStageName")}
        className="max-md:h-11"
        data-testid="workflow-stages-name"
      />
      <div className="flex items-center justify-end gap-3">
        <span className="text-xs text-muted-foreground" data-testid="in-place-scope">
          {t("inPlaceScopeWorkspace")}
        </span>
        <Button
          type="submit"
          size="sm"
          className="cursor-pointer max-md:h-11"
          disabled={!name.trim() || pending}
          data-testid="workflow-stages-apply"
        >
          {t("inPlaceApply")}
        </Button>
      </div>
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          {t("inPlaceAddStageFailed")}
        </p>
      )}
    </form>
  );
}
