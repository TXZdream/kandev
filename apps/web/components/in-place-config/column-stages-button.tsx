"use client";

import { useState } from "react";
import { IconAdjustmentsHorizontal } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { useFeature } from "@/hooks/domains/features/use-feature";
import { WorkflowStagesOverlay } from "./workflow-stages-overlay";

/** Board column header entry that edits the column's workflow stages in place. */
export function ColumnStagesButton({ stepId }: { stepId: string }) {
  const { t } = useTranslation("kanban");
  const enabled = useFeature("todayInbox");
  const [open, setOpen] = useState(false);
  if (!enabled) return null;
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
        data-testid="column-edit-stages"
      >
        <IconAdjustmentsHorizontal className="size-4" aria-hidden="true" />
      </Button>
      {open && <WorkflowStagesOverlay stepId={stepId} open onClose={() => setOpen(false)} />}
    </>
  );
}
