import { useCallback } from "react";
import { normalizeWorkspaceFilePath } from "@/lib/workspace-file-path";

/** Opens a tool-message file reference relative to the session worktree. */
export function useOpenFileAtLine(
  onOpenFile: ((path: string) => void) | undefined,
  worktreePath: string | null | undefined,
) {
  return useCallback(
    (path: string) => onOpenFile?.(normalizeWorkspaceFilePath(path, worktreePath)),
    [onOpenFile, worktreePath],
  );
}
