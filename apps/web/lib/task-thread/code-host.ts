import type { Repository } from "@/lib/types/http";

/**
 * Whether the task's code host should be reported unavailable: the task uses
 * a GitHub repository and the GitHub status check finished without a signed-in
 * connection. Local-only repositories never report a code host.
 */
export function codeHostUnavailable({
  taskRepositoryIds,
  repositories,
  statusLoaded,
  authenticated,
}: {
  taskRepositoryIds: readonly string[];
  repositories: readonly Repository[];
  statusLoaded: boolean;
  authenticated: boolean | null;
}): boolean {
  if (!statusLoaded || authenticated) return false;
  const ids = new Set(taskRepositoryIds);
  return repositories.some(
    (repository) => ids.has(repository.id) && repository.provider === "github",
  );
}
