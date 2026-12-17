import type { AppState } from "@/lib/state/store";
import type { TaskSession } from "@/lib/types/http";

/**
 * Whether a session is "live" (an agent is actively working). Office and
 * kanban sessions diverge here:
 *
 * - **Office sessions** (`agent_profile_id` is set) cycle RUNNING ↔ IDLE.
 *   IDLE means the agent process + executor backend are torn down and the
 *   conversation is paused; only RUNNING counts as live. Office sessions
 *   never enter `WAITING_FOR_INPUT`.
 * - **Kanban / quick-chat sessions** (`agent_profile_id` is unset) keep
 *   the per-launch warm model: between turns they sit in
 *   `WAITING_FOR_INPUT` with the executor still warm, which still counts
 *   as live so the topbar/sidebar indicators stay up.
 */
function isLiveSession(session: TaskSession): boolean {
  if (session.state === "RUNNING") return true;
  // Kanban sessions only — office sessions skip WAITING_FOR_INPUT entirely.
  if (!session.agent_profile_id && session.state === "WAITING_FOR_INPUT") {
    return true;
  }
  return false;
}

type SessionItems = AppState["taskSessions"]["items"];
// Sidebar rows share a count index. A task view only needs one task's latest session.
const sidebarBySnapshot = new WeakMap<
  SessionItems,
  {
    sessions: TaskSession[];
    counts: Map<string, number>;
  }
>();
const latestBySnapshot = new WeakMap<
  SessionItems,
  { taskId: string; session: TaskSession | null }
>();
const commandsByHistory = new WeakMap<readonly unknown[], number>();

export function selectActiveSessionsForAgent(state: AppState, agentProfileId: string): number {
  if (!agentProfileId) return 0;
  const items = state.taskSessions.items;
  const cached = sidebarBySnapshot.get(items);
  if (cached) return cached.counts.get(agentProfileId) ?? 0;
  const sessions = Object.values(items);
  const counts = new Map<string, number>();
  for (const session of sessions) {
    const agent = session.agent_profile_id;
    if (agent && isLiveSession(session)) counts.set(agent, (counts.get(agent) ?? 0) + 1);
  }
  sidebarBySnapshot.set(items, { sessions, counts });
  return counts.get(agentProfileId) ?? 0;
}

export function selectLiveSessionForTask(state: AppState, taskId: string): TaskSession | null {
  if (!taskId) return null;
  const items = state.taskSessions.items;
  const cached = latestBySnapshot.get(items);
  if (cached?.taskId === taskId) return cached.session;
  let best: TaskSession | null = null;
  for (const session of sidebarBySnapshot.get(items)?.sessions ?? Object.values(items)) {
    if (session.task_id !== taskId || !isLiveSession(session)) continue;
    if (!best || (session.started_at ?? "") > (best.started_at ?? "")) best = session;
  }
  latestBySnapshot.set(items, { taskId, session: best });
  return best;
}

/**
 * Returns the count of `tool_call` messages for the given session.
 * Drives the "ran N commands" segment in inline session timeline entries.
 */
export function selectCommandCount(state: AppState, sessionId: string): number {
  if (!sessionId) return 0;
  const messages = state.messages?.bySession?.[sessionId];
  if (!messages || messages.length === 0) return 0;
  const cached = commandsByHistory.get(messages);
  if (cached !== undefined) return cached;
  let count = 0;
  for (const msg of messages) {
    if (msg.type === "tool_call") count++;
  }
  commandsByHistory.set(messages, count);
  return count;
}
