import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useOptionalAppStore } from "@/components/state-provider";
import { selectTaskStatusSummary } from "@/lib/task-status-summary";
import type { TaskStatusSummary } from "@/lib/types/task-status-summary";
import { useUnreadDotLinger } from "./use-unread-dot-linger";
import { TaskUnreadDot } from "./task-unread-dot";

type Display = { id: string; session: string | null } | null;
const DisplayContext = createContext<Display>(null);
const SetDisplay = createContext<((value: Display) => void) | null>(null);
export function TaskUpdatesProvider({ children }: { children: ReactNode }) {
  const [display, setDisplay] = useState<Display>(null);
  return (
    <SetDisplay.Provider value={setDisplay}>
      <DisplayContext.Provider value={display}>{children}</DisplayContext.Provider>
    </SetDisplay.Provider>
  );
}
export function useViewedTask(id: string, session: string | null) {
  const set = useContext(SetDisplay);
  useEffect(() => {
    if (!set || !id) return;
    const visible = () => {
      set(document.visibilityState === "visible" ? { id, session } : null);
    };
    visible();
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      set(null);
    };
  }, [id, session, set]);
}
type Props = { id: string; summary?: TaskStatusSummary | null; sidebarUnread?: boolean };
function useLatestSummary({ id, summary }: Props) {
  const current = useOptionalAppStore((s) => s.taskOverview?.byId[id], undefined);
  const live = useOptionalAppStore(
    (s) => s.sidebarStatusSummaryByWorkspaceId?.[s.workspaces?.activeId ?? ""]?.[id],
    undefined,
  );
  const latest = selectTaskStatusSummary(summary, [current?.statusSummary, live]);
  return latest;
}
export function TaskUpdateIndicator({ id, summary, sidebarUnread }: Props) {
  const displayed = useContext(DisplayContext);
  const enabled = useOptionalAppStore((s) => s.userSettings?.unreadTaskDot ?? true, true);
  const delay = useOptionalAppStore((s) => s.userSettings?.unreadTaskDotHideDelaySeconds ?? 2, 2);
  const latest = useLatestSummary({ id, summary });
  const selected = displayed?.id === id;
  const unread =
    sidebarUnread ??
    latest?.unread_session_ids?.some((s) => !selected || s !== displayed.session) ??
    false;
  const linger = useUnreadDotLinger(
    selected,
    enabled && !!latest?.unread_session_ids?.length,
    delay * 1000,
  );
  return enabled && (unread || linger) ? <TaskUnreadDot /> : null;
}
