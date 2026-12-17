import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  useMemo,
  type ReactNode,
} from "react";
import { pushNavigationState, replaceNavigationState } from "@/lib/routing/navigation-guard";
import { LOCATION_CHANGE_EVENT } from "@/lib/routing/navigation-event";
import { useAppStore, useAppStoreApi } from "@/components/state-provider";
import type { AppState } from "@/lib/state/store";
import { generateUUID } from "@/lib/uuid";

type Target = { taskId: string; sessionId?: string; workspaceId: string; owner: string };
type Panel = {
  target: Target | null;
  open: (taskId: string, sessionId?: string) => void;
  close: () => void;
};
const Context = createContext<Panel | null>(null);
export const useTaskConversation = () => useContext(Context);
export const InTaskPanel = createContext(false);

function preferredSession(state: AppState, workspaceId: string, taskId: string) {
  const summary =
    state.sidebarStatusSummaryByWorkspaceId?.[workspaceId]?.[taskId] ??
    state.taskOverview.byId[taskId]?.statusSummary;
  const unread = summary?.unread_session_ids;
  if (summary?.pending_action) return summary.primary_session?.id;
  return unread?.length === 1 ? unread[0] : undefined;
}
export function TaskConversationProvider({ children }: { children: ReactNode }) {
  const workspaceId = useAppStore((s) => s.workspaces.activeId);
  const store = useAppStoreApi();
  const [owner] = useState(generateUUID);
  const [target, setTarget] = useState<Target | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const open = useCallback(
    (taskId: string, sessionId?: string) => {
      if (!workspaceId) return;
      const current = history.state?.taskConversation;
      const replacing = current?.owner === owner;
      if (replacing && current.taskId === taskId && (!sessionId || current.sessionId === sessionId))
        return;
      const state = store.getState();
      const next = {
        owner,
        workspaceId,
        taskId,
        sessionId: sessionId ?? preferredSession(state, workspaceId, taskId),
      };
      const source = document.activeElement;
      const write = replacing ? replaceNavigationState : pushNavigationState;
      write({ ...history.state, taskConversation: next }, "", location.href, () => {
        if (source instanceof HTMLElement) trigger.current = source;
        setTarget(next);
      });
    },
    [owner, workspaceId, store],
  );
  const close = useCallback(() => {
    if (history.state?.taskConversation?.owner === owner) history.back();
    else setTarget(null);
  }, [owner]);
  useEffect(() => {
    function sync() {
      const current = history.state?.taskConversation;
      if (current?.owner === owner && current.workspaceId === workspaceId) setTarget(current);
      else setTarget(null);
    }
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener(LOCATION_CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener(LOCATION_CHANGE_EVENT, sync);
    };
  }, [owner, workspaceId]);
  useEffect(() => {
    if (target || !trigger.current) return;
    const el = trigger.current;
    trigger.current = null;
    const id = requestAnimationFrame(() => {
      if (el.isConnected) el.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [target]);
  const value = useMemo(
    () => ({ target: target?.workspaceId === workspaceId ? target : null, open, close }),
    [target, workspaceId, open, close],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
