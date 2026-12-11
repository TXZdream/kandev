"use client";

import { IconAlertTriangle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import Link from "@/components/routing/app-link";
import { useAppStore } from "@/components/state-provider";
import { linkToTaskOverview } from "@/lib/links";

export function TaskLoadErrorState({
  temporaryError = false,
  retrying = false,
  onRetry,
}: {
  temporaryError?: boolean;
  retrying?: boolean;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const activeWorkspaceId = useAppStore((state) => state.workspaces.activeId);

  return (
    <div
      className="flex h-full min-h-0 w-full items-center justify-center bg-background px-4"
      data-testid="task-load-error-state"
    >
      <div
        className="flex min-h-24 max-w-sm min-w-0 flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground"
        role={temporaryError ? "status" : undefined}
        aria-live={temporaryError ? "polite" : undefined}
        aria-busy={retrying}
      >
        <IconAlertTriangle className="h-5 w-5 text-destructive" aria-hidden="true" />
        <div className="space-y-1">
          <div className="font-medium text-foreground">
            {t(temporaryError ? "common:taskReadTemporarilyUnavailable" : "common:taskUnavailable")}
          </div>
          <div>
            {t(
              temporaryError
                ? "common:taskReadTemporarilyUnavailableDescription"
                : "common:taskUnavailableDescription",
            )}
          </div>
        </div>
        {temporaryError && retrying ? (
          <div className="text-muted-foreground">{t("task:retrying")}</div>
        ) : null}
        {temporaryError && onRetry ? (
          <Button
            size="default"
            className="w-full max-w-xs"
            disabled={retrying}
            onClick={onRetry}
            data-testid="task-read-retry"
          >
            {t("task:retry")}
          </Button>
        ) : null}
        <Button
          asChild
          size="default"
          className="w-full max-w-xs px-3"
          data-testid="task-unavailable-overview-link"
        >
          <Link href={linkToTaskOverview({ workspaceId: activeWorkspaceId ?? undefined })}>
            {t("common:backToTaskOverview")}
          </Link>
        </Button>
      </div>
    </div>
  );
}
