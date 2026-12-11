"use client";

import { useState } from "react";
import { IconAdjustmentsHorizontal } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { useAppStore } from "@/components/state-provider";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { boardWorkflowIdForStep } from "@/lib/in-place-config/board-workflow";
import { WorkflowStagesOverlay } from "./workflow-stages-overlay";

/** Board column header entry that edits the column's workflow stages in place. */
export function ColumnStagesButton({ stepId }: { stepId: string }) {
  const workflowId = useAppStore((state) => boardWorkflowIdForStep(state, stepId));
  return <EditStagesButton workflowId={workflowId} testId="column-edit-stages" />;
}

/** Opens the stage editor for a workflow over the current page. */
export function EditStagesButton({
  workflowId,
  testId,
}: {
  workflowId: string | null | undefined;
  testId: string;
}) {
  const { t } = useTranslation("kanban");
  const enabled = useFeature("todayInbox");
  const [open, setOpen] = useState(false);
  if (!enabled || !workflowId) return null;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 cursor-pointer text-muted-foreground max-md:size-11 [@media(pointer:coarse)]:size-11"
        aria-label={t("inPlaceEditStages")}
        title={t("inPlaceEditStages")}
        onClick={() => setOpen(true)}
        data-testid={testId}
      >
        <IconAdjustmentsHorizontal className="size-4" aria-hidden="true" />
      </Button>
      {open && (
        <WorkflowStagesOverlay workflowId={workflowId} open onClose={() => setOpen(false)} />
      )}
    </>
  );
}
