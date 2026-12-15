"use client";

import { resolveExternalVcsBranchURL } from "@/lib/utils/external-vcs-file-url";
import { useSessionGitStatus } from "@/hooks/domains/session/use-session-git-status";
import { IconGitBranch } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/components/state-provider";
import { PRStatusChip } from "@/components/github/pr-status-chip";
import { normalizeTaskPRs, PRTaskIcon } from "@/components/github/pr-task-icon";
import { useGitHubStatus } from "@/hooks/domains/github/use-github-status";
import { getTaskPRsForCurrentWorkspace } from "@/hooks/domains/github/use-task-pr-tooltip-hydration";
import { useGitLabStatus } from "@/hooks/domains/gitlab/use-gitlab-status";
import { codeHostUnavailable, taskCodeHosts } from "@/lib/task-thread/code-host";
import type { Repository, Task } from "@/lib/types/http";

const NO_REPOSITORIES: Repository[] = [];

function PublishedBranch({
  sessionId,
  repository,
}: {
  sessionId: string | null;
  repository: Repository;
}) {
  const git = useSessionGitStatus(sessionId);
  if (!git?.branch || git.is_submodule || (git.status_state && git.status_state !== "ready"))
    return null;
  const url = resolveExternalVcsBranchURL(repository, git.branch, git.remote_branch);
  if (!url) return null;
  return (
    <a
      data-testid="task-thread-branch"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={git.branch}
      className="inline-flex min-w-0 max-w-48 items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:ring-2 max-md:min-h-11 pointer-coarse:min-h-11"
    >
      <IconGitBranch className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate font-mono">{git.branch}</span>
    </a>
  );
}

/** A session-wide status is unambiguous only for a single task repository. */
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
  const hosts = taskCodeHosts(
    (task.repositories ?? []).map((repository) => repository.repository_id),
    repositories,
  );
  const github = useGitHubStatus(task.workspace_id);
  // An empty workspace id skips the GitLab request for tasks that do not use it.
  const gitlab = useGitLabStatus(hosts.includes("gitlab") ? task.workspace_id : "");
  const unavailable = codeHostUnavailable(hosts, {
    github: github.loaded ? (github.status?.authenticated ?? false) : null,
    gitlab: gitlab.status?.authenticated ?? (gitlab.loading ? null : false),
  });
  if (!unavailable) {
    const links = task.repositories ?? [];
    const repository =
      links.length === 1
        ? repositories.find((repo) => repo.id === links[0].repository_id)
        : undefined;
    if (!repository || hosts.length === 0) return null;
    return <PublishedBranch sessionId={sessionId} repository={repository} />;
  }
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

/**
 * The task's pull request status. A single merged or closed PR stays visible
 * as its state icon, so the PR remains one click away after it settles.
 */
export function TaskThreadPRStatus({ taskId }: { taskId: string }) {
  const settledOnly = useAppStore((state) => {
    const prs = normalizeTaskPRs(getTaskPRsForCurrentWorkspace(state, taskId));
    return prs.length === 1 && (prs[0].state === "merged" || prs[0].state === "closed");
  });
  return settledOnly ? <PRTaskIcon taskId={taskId} /> : <PRStatusChip taskId={taskId} />;
}
