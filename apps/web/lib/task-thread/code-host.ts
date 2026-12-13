import type { Repository } from "@/lib/types/http";

const CODE_HOSTS = ["github", "gitlab"] as const;

export type CodeHost = (typeof CODE_HOSTS)[number];

/** The code hosts behind the task repositories. Local repositories have none. */
export function taskCodeHosts(
  taskRepositoryIds: readonly string[],
  repositories: readonly Repository[],
): CodeHost[] {
  const ids = new Set(taskRepositoryIds);
  return CODE_HOSTS.filter((host) =>
    repositories.some((repository) => ids.has(repository.id) && repository.provider === host),
  );
}

/**
 * Whether one of the task code hosts finished its status check without a
 * signed-in connection. `null` means the check has not finished.
 */
export function codeHostUnavailable(
  hosts: readonly CodeHost[],
  connected: Readonly<Record<CodeHost, boolean | null>>,
): boolean {
  return hosts.some((host) => connected[host] === false);
}
