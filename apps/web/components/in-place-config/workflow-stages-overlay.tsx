"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@kandev/ui/input";
import { useAppStore } from "@/components/state-provider";
import { ChangeReceipt } from "@/components/quick-chat/change-receipts";
import { createWorkflowStep } from "@/lib/api/domains/workflow-api";
import { boardWorkflowForStep, type BoardWorkflow } from "@/lib/in-place-config/board-workflow";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { InPlaceSheet } from "./in-place-sheet";
import { ApplyRow, StageEditor } from "./stage-editor";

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
          <StageList
            steps={workflow.steps}
            onApplied={(change) => change && setChanges((list) => [...list, change])}
          />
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

function StageList({
  steps,
  onApplied,
}: {
  steps: BoardWorkflow["steps"];
  onApplied: (change: WorkspaceChange | undefined) => void;
}) {
  const { t } = useTranslation("kanban");
  const [editingId, setEditingId] = useState<string | null>(null);
  return (
    <ol className="flex flex-col gap-1 text-sm" data-testid="workflow-stages-list">
      {steps.map((step, index) => (
        <li key={step.id} className="flex flex-col gap-1">
          <button
            type="button"
            className="flex min-h-8 cursor-pointer items-center gap-2 rounded px-1 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
            aria-expanded={editingId === step.id}
            aria-label={t("inPlaceEditStage", { name: step.title })}
            onClick={() => setEditingId(editingId === step.id ? null : step.id)}
            data-testid="workflow-stage-row"
          >
            <span className="w-5 text-right text-xs tabular-nums text-muted-foreground">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1 truncate">{step.title}</span>
          </button>
          {editingId === step.id && (
            <StageEditor
              stage={step}
              onApplied={(change) => {
                setEditingId(null);
                onApplied(change);
              }}
            />
          )}
        </li>
      ))}
    </ol>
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
      <ApplyRow disabled={!name.trim() || pending} testId="workflow-stages-apply" />
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          {t("inPlaceAddStageFailed")}
        </p>
      )}
    </form>
  );
}
