import type { AppState } from "@/lib/state/store";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useAppStore, useOptionalAppStore, useAppStoreApi } from "@/components/state-provider";
import { createUpdateTracker, summaryObservation } from "@/lib/state/task-update-state";
import { selectTaskStatusSummary } from "@/lib/task-status-summary";
import type { TaskStatusSummary } from "@/lib/types/task-status-summary";
import { useUnreadDotLinger } from "./use-unread-dot-linger";
import { TaskUnreadDot } from "./task-unread-dot";

type Tracker = ReturnType<typeof createUpdateTracker>;
const TrackerContext = createContext<Tracker | null>(null);
const DisplayContext = createContext<{ id: string; session: string | null } | null>(null);
const noSubscribe = () => () => {};

export function TaskUpdatesProvider({ children }: { children: ReactNode }) {
  const store = useAppStoreApi();
  const user = useAppStore((s) => (s.auth.mode === "disabled" ? "local" : s.auth.user?.id));
  const workspace = useAppStore((s) => s.workspaces.activeId);
  const key = workspace && user ? JSON.stringify(["task-updates", user, workspace]) : null;
  const tracker = useMemo(() => createUpdateTracker(key), [key]);
  const [display, setDisplay] = useState<{ id: string; session: string | null } | null>(null);
  useEffect(() => {
    if (!workspace) return;
    const sync = (state: AppState, previous?: AppState) => {
      const current = state.taskOverview.byId;
      const summaries = state.sidebarStatusSummaryByWorkspaceId[workspace];
      const prior = previous?.sidebarStatusSummaryByWorkspaceId[workspace];
      if (current !== previous?.taskOverview.byId) {
        for (const row of Object.values(current)) {
          if (row === previous?.taskOverview.byId[row.id] || row.workspaceId !== workspace)
            continue;
          tracker.observe(row.id, {
            state: row.state,
            step: row.workflowStepId,
            updated: Date.parse(row.updatedAt ?? "") || undefined,
            ...summaryObservation(row.statusSummary),
          });
        }
      }
      if (summaries !== prior)
        for (const [id, summary] of Object.entries(summaries ?? {})) {
          if (summary !== (prior ?? {})[id]) tracker.observe(id, summaryObservation(summary));
        }
    };
    sync(store.getState());
    return store.subscribe((state, previous) => {
      if (state.workspaces.activeId === workspace) sync(state, previous);
    });
  }, [tracker, store, workspace]);
  return (
    <TrackerContext.Provider value={tracker}>
      <SetDisplay.Provider value={setDisplay}>
        <DisplayContext.Provider value={display}>{children}</DisplayContext.Provider>
      </SetDisplay.Provider>
    </TrackerContext.Provider>
  );
}

const SetDisplay = createContext<
  ((value: { id: string; session: string | null } | null) => void) | null
>(null);
function usePending(id: string) {
  const tracker = useContext(TrackerContext);
  return useSyncExternalStore(
    tracker?.subscribe ?? noSubscribe,
    () => tracker?.pending(id) ?? 0,
    () => 0,
  );
}

export function useViewedTask(id: string, session: string | null) {
  const tracker = useContext(TrackerContext);
  const set = useContext(SetDisplay);
  const generation = usePending(id);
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
  useEffect(() => {
    if (!tracker || !generation) return;
    const read = () => {
      if (document.visibilityState === "visible") tracker.read(id, generation);
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [tracker, id, generation]);
}

type Props = {
  id: string;
  summary?: TaskStatusSummary | null;
  state?: string;
  step?: string;
  updatedAt?: string;
  sidebarUnread?: boolean;
};
function hasUpdates(pending: boolean, summary?: TaskStatusSummary | null) {
  return pending || !!summary?.unread_session_ids?.length;
}
function useLatestSummary({ id, summary }: Props) {
  const current = useOptionalAppStore((s) => s.taskOverview?.byId[id], undefined);
  const live = useOptionalAppStore(
    (s) => s.sidebarStatusSummaryByWorkspaceId?.[s.workspaces?.activeId ?? ""]?.[id],
    undefined,
  );
  const latest = selectTaskStatusSummary(summary, [current?.statusSummary, live]);
  return latest;
}
export function TaskUpdateIndicator({ id, summary, state, step, updatedAt, sidebarUnread }: Props) {
  const tracker = useContext(TrackerContext);
  const displayed = useContext(DisplayContext);
  const enabled = useOptionalAppStore((s) => s.userSettings?.unreadTaskDot ?? true, true);
  const delay = useOptionalAppStore((s) => s.userSettings?.unreadTaskDotHideDelaySeconds ?? 2, 2);
  const latest = useLatestSummary({ id, summary });
  useEffect(() => {
    if (!state && !step && !latest) return;
    tracker?.observe(id, {
      state,
      step,
      updated: Date.parse(updatedAt ?? "") || undefined,
      ...summaryObservation(latest),
    });
  }, [tracker, id, state, step, updatedAt, latest]);
  const pending = usePending(id) > 0;
  const selected = displayed?.id === id;
  const unread =
    sidebarUnread ??
    latest?.unread_session_ids?.some((s) => !selected || s !== displayed.session) ??
    false;
  const linger = useUnreadDotLinger(selected, enabled && hasUpdates(pending, latest), delay * 1000);
  if (!enabled || !(unread || pending || linger)) return null;
  return <TaskUnreadDot status={pending || (!unread && linger)} messages={unread} />;
}
