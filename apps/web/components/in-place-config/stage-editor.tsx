"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { Input } from "@kandev/ui/input";
import { Textarea } from "@kandev/ui/textarea";
import { getWorkflowStep, updateWorkflowStepText } from "@/lib/api/domains/workflow-api";
import type { WorkspaceChange } from "@/lib/types/workspace-change";
import { changedStageFields } from "@/lib/in-place-config/stage-fields";

type Stage = { id: string; title: string };

/** The stage's stored instructions; the board's copy of a step may omit them. */
function useStoredPrompt(stepId: string) {
  const [prompt, setPrompt] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getWorkflowStep(stepId)
      .then((step) => !cancelled && setPrompt(step.prompt ?? ""))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [stepId]);
  return { prompt, failed };
}

/** The scope note and Apply button every in-place form ends with. */
export function ApplyRow({ disabled, testId }: { disabled: boolean; testId: string }) {
  const { t } = useTranslation("kanban");
  return (
    <div className="flex items-center justify-end gap-3">
      <span className="text-xs text-muted-foreground" data-testid="in-place-scope">
        {t("inPlaceScopeWorkspace")}
      </span>
      <Button
        type="submit"
        size="sm"
        className="cursor-pointer max-md:h-11"
        disabled={disabled}
        data-testid={testId}
      >
        {t("inPlaceApply")}
      </Button>
    </div>
  );
}

/** Renames a stage and rewrites its instructions in one journaled change. */
export function StageEditor({
  stage,
  onApplied,
}: {
  stage: Stage;
  onApplied: (change: WorkspaceChange | undefined) => void;
}) {
  const { t } = useTranslation("kanban");
  const stored = useStoredPrompt(stage.id);
  const [name, setName] = useState(stage.title);
  const [draftPrompt, setDraftPrompt] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const trimmed = name.trim();
  const prompt = draftPrompt ?? stored.prompt ?? "";
  const fields = changedStageFields(
    { name: stage.title, prompt: stored.prompt ?? "" },
    { name: trimmed, prompt },
  );
  const changed = stored.prompt !== null && Object.keys(fields).length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed || !changed || pending) return;
    setPending(true);
    setFailed(false);
    try {
      const step = await updateWorkflowStepText(stage.id, fields);
      onApplied(step.change);
    } catch {
      setFailed(true);
      setPending(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-2 rounded-md border border-border/70 bg-card p-2"
      onSubmit={(event) => void submit(event)}
      data-testid="stage-editor"
    >
      <label
        className="text-xs font-medium text-muted-foreground"
        htmlFor={`stage-name-${stage.id}`}
      >
        {t("inPlaceStageName")}
      </label>
      <Input
        id={`stage-name-${stage.id}`}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className="max-md:h-11"
        data-testid="stage-editor-name"
      />
      <label
        className="text-xs font-medium text-muted-foreground"
        htmlFor={`stage-prompt-${stage.id}`}
      >
        {t("inPlaceStageInstructions")}
      </label>
      <Textarea
        id={`stage-prompt-${stage.id}`}
        value={prompt}
        onChange={(event) => setDraftPrompt(event.target.value)}
        disabled={stored.prompt === null}
        rows={4}
        placeholder={t("inPlaceStageInstructionsPlaceholder")}
        data-testid="stage-editor-prompt"
      />
      <ApplyRow disabled={!trimmed || !changed || pending} testId="stage-editor-apply" />
      {(failed || stored.failed) && (
        <p role="alert" className="text-xs text-destructive">
          {t("inPlaceUpdateStageFailed")}
        </p>
      )}
    </form>
  );
}
