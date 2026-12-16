import { isQuickChatSetupSessionId } from "@/lib/state/slices/ui/quick-chat-session";
import type { QuickChatSession } from "@/lib/state/slices/ui/types";

export type QuickChatTimestampSource = {
  started_at?: string | null;
  updated_at?: string | null;
};

function parseTimestampMs(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function recencyMs(
  session: QuickChatSession,
  taskSessions: Record<string, QuickChatTimestampSource | undefined> | undefined,
  lastSettledAtBySession: Record<string, string | undefined> | undefined,
): number {
  const record = taskSessions?.[session.sessionId];
  return Math.max(
    parseTimestampMs(lastSettledAtBySession?.[session.sessionId]),
    parseTimestampMs(record?.updated_at),
    parseTimestampMs(record?.started_at),
  );
}

/**
 * Separates unsent setup drafts from persisted conversations and sorts
 * persisted conversations by most recent activity descending.
 */
export function sortQuickChatHistory(
  sessions: QuickChatSession[],
  taskSessions?: Record<string, QuickChatTimestampSource | undefined>,
  lastSettledAtBySession?: Record<string, string | undefined>,
): { setupSessions: QuickChatSession[]; persistedSessions: QuickChatSession[] } {
  const setupSessions: QuickChatSession[] = [];
  const indexedPersisted: Array<{ session: QuickChatSession; index: number; ts: number }> = [];

  sessions.forEach((session, index) => {
    if (isQuickChatSetupSessionId(session.sessionId)) {
      setupSessions.push(session);
      return;
    }
    indexedPersisted.push({
      session,
      index,
      ts: recencyMs(session, taskSessions, lastSettledAtBySession),
    });
  });

  indexedPersisted.sort((a, b) => {
    if (b.ts !== a.ts) return b.ts - a.ts;
    return b.index - a.index;
  });

  return {
    setupSessions,
    persistedSessions: indexedPersisted.map((entry) => entry.session),
  };
}

/**
 * Selects the adjacent persisted conversation to focus after deleting one:
 * next row if available, otherwise the previous row, or null when none remain.
 */
export function nextConversationAfterDelete(
  orderedPersisted: QuickChatSession[],
  deletedSessionId: string,
): string | null {
  const index = orderedPersisted.findIndex((item) => item.sessionId === deletedSessionId);
  if (index < 0 || orderedPersisted.length <= 1) return null;
  const target =
    index + 1 < orderedPersisted.length ? orderedPersisted[index + 1] : orderedPersisted[index - 1];
  return target?.sessionId ?? null;
}
