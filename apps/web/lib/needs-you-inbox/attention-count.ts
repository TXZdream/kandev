import type { AppState } from "@/lib/state/store";
import {
  selectNeedsYouInboxStatus,
  selectNeedsYouInboxCount,
  selectNeedsYouInboxHasMore,
  selectNeedsYouInboxLastAppliedOk,
} from "@/lib/state/slices/needs-you-inbox/selectors";
import {
  selectFailedInboxStatus,
  selectFailedInboxTruncated,
} from "@/lib/state/slices/failed-inbox/selectors";
import { emptyPRAttentionWorkspace } from "@/lib/state/slices/pr-attention/pr-attention-slice";
const EMPTY = emptyPRAttentionWorkspace();
export function selectPRAttention(state: AppState) {
  return state.prAttention.byWorkspaceId[state.workspaces.activeId ?? ""] ?? EMPTY;
}
export function selectAttentionCount(state: AppState) {
  return selectNeedsYouInboxCount(state) + selectPRAttention(state).count;
}
export function selectAttentionIncomplete(state: AppState) {
  if (!state.workspaces.activeId) return false;
  const pr = selectPRAttention(state);
  return (
    !selectNeedsYouInboxLastAppliedOk(state) ||
    !pr.complete ||
    pr.status === "error" ||
    (selectAttentionCount(state) === 0 && selectAttentionTruncated(state)) ||
    (pr.health.state !== "ready" && pr.health.state !== "not_configured")
  );
}

export function selectAttentionTruncated(state: AppState) {
  if (!state.workspaces.activeId) return false;
  const pr = selectPRAttention(state);
  return selectNeedsYouInboxHasMore(state) || pr.hasMore;
}

export function formatAttentionCountLabel(
  count: number,
  incomplete: boolean,
  truncated = false,
): string | null {
  if (incomplete) return count > 0 ? `${count} !` : "!";
  if (count > 0) return truncated ? `${count}+` : `${count}`;
  return null;
}

export function selectTodayAttentionStatus(state: AppState) {
  if (!state.features.needsYouInbox) return "disabled";
  const pr = selectPRAttention(state);
  const questions = selectNeedsYouInboxStatus(state);
  const failed = selectFailedInboxStatus(state);
  if (pr.status === "error" || questions === "error" || failed === "error") return "incomplete";
  if (
    pr.status === "idle" ||
    (pr.status === "loading" && (!pr.complete || pr.count > pr.tasks.length)) ||
    failed !== "ready" ||
    !selectNeedsYouInboxLastAppliedOk(state)
  )
    return "loading";
  if (selectAttentionIncomplete(state)) return "incomplete";
  if (selectAttentionTruncated(state) || selectFailedInboxTruncated(state)) return "truncated";
  return "ready";
}
