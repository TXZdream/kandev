"use client";

import { IconGitBranch } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/components/state-provider";
import { useGitHubStatus } from "@/hooks/domains/github/use-github-status";
import { codeHostUnavailable } from "@/lib/task-thread/code-host";
import type { Repository, Task } from "@/lib/types/http";

const NO_REPOSITORIES: Repository[] = [];

/** Branch name and a note when the task's code host cannot be reached. */
export function TaskThreadCodeHostNote({
  task,
  sessionId,
}: {
  task: Task;
  sessionId: string | null;
}) {
  const { t } = useTranslation("task");
  const repositories = useAppStore(
    (state) => state.repositories.itemsByWorkspaceId[task.workspace_id] ?? NO_REPOSITORIES,
  );
  const branch = useAppStore((state) =>
    sessionId ? state.taskSessions.items[sessionId]?.worktree_branch : undefined,
  );
  const { status, loaded } = useGitHubStatus(task.workspace_id);
  const unavailable = codeHostUnavailable({
    taskRepositoryIds: (task.repositories ?? []).map((repository) => repository.repository_id),
    repositories,
    statusLoaded: loaded,
    authenticated: status?.authenticated ?? null,
  });
  if (!unavailable) return null;
  return (
    <span
      className="inline-flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
      data-testid="task-thread-code-host-unavailable"
    >
      {branch && (
        <>
          <IconGitBranch className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate font-mono">{branch}</span>
          <span aria-hidden="true">·</span>
        </>
      )}
      <span className="shrink-0">{t("taskThreadCodeHostUnavailable")}</span>
    </span>
  );
}
