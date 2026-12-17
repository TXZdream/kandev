import { sortQuickChatHistory } from "./quick-chat-history-order";
import {
  hasPendingPermissionForSession,
  hasPendingClarificationForSession,
  clarificationTurnIdForSession,
} from "@/lib/utils/pending-clarification";
import type { AppState } from "@/lib/state/store";
import { isSessionWorking } from "@/lib/session-working";

import { selectQuickChatHasUnseenIdle } from "./quick-chat-unseen-selectors";

export type QuickChatActivityState = "running" | "finished" | null;

/** Returns whether one session has live agent, background, or prepare work. */
export function selectQuickChatSessionIsWorking(
  state: Pick<AssistantSnapshot, "taskSessions" | "prepareProgress">,
  sessionId: string,
): boolean {
  const session = state.taskSessions?.items?.[sessionId];
  return (
    isSessionWorking(session) ||
    state.prepareProgress?.bySessionId?.[sessionId]?.status === "preparing"
  );
}

/** Derives the activity bubble for one workspace's closed Quick Chat entry. */
export function selectQuickChatActivity(
  state: AppState,
  workspaceId: string | null | undefined,
): QuickChatActivityState {
  if (!workspaceId || state.quickChat?.isOpen) return null;

  if (selectQuickChatHasUnseenIdle(state, workspaceId)) return "finished";
  const unread = state.quickChat.sessions.some(
    (session) =>
      session.workspaceId === workspaceId &&
      selectAssistantReplyUnread(state, workspaceId, session.sessionId, session.taskId),
  );
  return unread ? "finished" : null;
}

type AssistantSnapshot = Pick<AppState, "quickChat"> &
  Partial<
    Pick<
      AppState,
      | "messages"
      | "turns"
      | "taskSessions"
      | "workspaceChanges"
      | "prepareProgress"
      | "sidebarStatusSummaryByWorkspaceId"
    >
  >;

function needsReply(state: AssistantSnapshot, id: string) {
  const record = state.taskSessions?.items?.[id];
  const messages = state.messages?.bySession;
  if (!messages?.[id]) return Boolean(record?.pending_action);
  return (
    hasPendingPermissionForSession(messages, id) ||
    hasPendingClarificationForSession(messages, id, {
      currentTurnId: record
        ? clarificationTurnIdForSession(record.state, state.turns?.bySession[id])
        : undefined,
      pendingAction: record?.pending_action,
    })
  );
}

function assistantSummary(
  state: AssistantSnapshot,
  workspaceId: string,
  id: string,
  taskId?: string | null,
) {
  const task = taskId ?? state.taskSessions?.items?.[id]?.task_id;
  const summary = task ? state.sidebarStatusSummaryByWorkspaceId?.[workspaceId]?.[task] : undefined;
  return summary;
}
function summaryNeedsReply(summary: ReturnType<typeof assistantSummary>, id: string) {
  return summary?.primary_session?.id === id && summary.pending_action;
}
export function selectAssistantReplyUnread(
  state: AssistantSnapshot,
  workspaceId: string,
  id: string,
  taskId?: string | null,
) {
  return hasUnread(state, workspaceId, id, assistantSummary(state, workspaceId, id, taskId));
}
function hasUnread(
  state: AssistantSnapshot,
  workspaceId: string,
  id: string,
  summary: ReturnType<typeof assistantSummary>,
) {
  return (
    state.quickChat.unseenIdleByWorkspace?.[workspaceId]?.[id] ||
    summary?.unread_session_ids?.includes(id)
  );
}
function heldSessions(state: AssistantSnapshot, workspaceId: string) {
  const held = new Set(
    Object.values(state.workspaceChanges?.holdsById ?? {})
      .filter((h) => h?.status === "held" && h.workspace_id === workspaceId)
      .map((h) => h?.session_id),
  );
  return held;
}
/** Resolve once on launch. An idle selection is history, not a request for attention. */
export function selectAssistantConversation(
  state: AssistantSnapshot,
  workspaceId: string,
  sessions = state.quickChat.sessions,
) {
  const chat = state.quickChat;
  const candidates = sessions.filter(
    (s) =>
      s.workspaceId === workspaceId &&
      (s.kind ?? "chat") === "chat" &&
      !chat.tombstonedSessions?.[s.sessionId],
  );
  const { persistedSessions } = sortQuickChatHistory(
    candidates,
    state.taskSessions?.items,
    chat.lastSettledAtBySession,
  );
  const held = heldSessions(state, workspaceId);
  let working: string | undefined;
  let unread: string | undefined;
  for (const { sessionId: id, taskId, startupPending } of persistedSessions) {
    const summary = assistantSummary(state, workspaceId, id, taskId);
    if (held.has(id) || needsReply(state, id) || summaryNeedsReply(summary, id)) return id;
    if (selectQuickChatSessionIsWorking(state, id) || startupPending) working ??= id;
    if (hasUnread(state, workspaceId, id, summary)) unread ??= id;
  }
  return working ?? unread;
}
