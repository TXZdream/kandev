"use client";

import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";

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
