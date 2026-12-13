"use client";

import {
  EnsureSessionErrorBanner,
  getSessionRecoveryRetry,
  SessionRecoveryFeedback,
} from "@/components/task/ensure-session-error";
import { TaskMoveErrorBanner } from "@/components/task/task-move-error-banner";
import {
  TaskNavigationReadFeedback,
  type TaskNavigationReadRecovery,
} from "@/components/task/task-navigation-read-feedback";
import { TaskSharedError } from "@/components/task/task-shared-error";
import type { TaskThreadSession } from "./use-task-thread-session";

/** What went wrong with the task itself, above the conversation. */
export function TaskThreadFeedback({
  workspaceId,
  session,
  moveError,
  readRecovery,
}: {
  workspaceId: string;
  session: TaskThreadSession;
  moveError: unknown;
  readRecovery?: TaskNavigationReadRecovery;
}) {
  const { ensureSession, resumption } = session;
  return (
    <>
      {moveError !== null && <TaskMoveErrorBanner error={moveError} />}
      {ensureSession.status === "error" && (
        <EnsureSessionErrorBanner
          error={ensureSession.error}
          onRetry={ensureSession.retry}
          workspaceId={workspaceId}
        />
      )}
      <TaskNavigationReadFeedback recovery={readRecovery} />
      {!session.recoveryReportedInChat && (
        <SessionRecoveryFeedback
          ownedByChat={session.recoveryOwnedByChat}
          error={resumption.error}
          notice={resumption.notice}
          recoveryFailure={resumption.recoveryFailure}
          onRetry={getSessionRecoveryRetry(resumption)}
          retryDisabled={
            resumption.resumptionState === "checking" || resumption.resumptionState === "resuming"
          }
          workspaceId={workspaceId}
        />
      )}
      <TaskSharedError />
    </>
  );
}
