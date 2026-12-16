"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { useAppStore } from "@/components/state-provider";
import { useQuickChatLauncher } from "@/hooks/use-quick-chat-launcher";

export type InlineDestination = { element: HTMLElement; workspaceId: string; activity: ReactNode };
export const RegisterInlineChat = createContext<(destination: InlineDestination | null) => void>(
  () => {},
);
export const InlineChatActivity = createContext<ReactNode>(null);

export function InlineChat({
  workspaceId,
  activity,
}: Pick<InlineDestination, "workspaceId" | "activity">) {
  const register = useContext(RegisterInlineChat);
  const root = useRef<HTMLDivElement>(null);
  const open = useQuickChatLauncher(workspaceId);
  const close = useAppStore((s) => s.closeQuickChat);
  const selected = useAppStore(
    ({ quickChat }) =>
      quickChat.isOpen &&
      (quickChat.pendingOpen?.workspaceId === workspaceId ||
        quickChat.sessions.some(
          (s) => s.sessionId === quickChat.activeSessionId && s.workspaceId === workspaceId,
        )),
  );
  useLayoutEffect(() => {
    if (root.current) register({ element: root.current, workspaceId, activity });
    return () => register(null);
  }, [register, workspaceId, activity]);
  useLayoutEffect(() => () => close(), [close, workspaceId]);
  useEffect(() => {
    if (!selected) open();
  }, [open, selected]);
  return (
    <div
      ref={root}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      data-testid="today-conversation"
    />
  );
}
