"use client";

import { useCallback, useEffect, useRef } from "react";
import { IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui/button";
import { useAppStore } from "@/components/state-provider";
import { useClarificationEscapeGuard } from "@/hooks/use-clarification-escape-guard";
import {
  selectAssistantReplyUnread,
  selectQuickChatSessionIsWorking,
} from "@/lib/state/slices/ui/quick-chat-activity-selectors";
import { isQuickChatSetupSessionId } from "@/lib/state/slices/ui/quick-chat-session";
import type { QuickChatSession } from "@/lib/state/slices/ui/types";
import type { TFunction } from "i18next";
import { cn } from "@/lib/utils";
import { QuickChatHistoryRow } from "./quick-chat-history-row";
import { conversationTabReference } from "./use-quick-chat-tab-order";

export function quickChatDisplayName(t: TFunction, session: QuickChatSession, index: number) {
  if (!isQuickChatSetupSessionId(session.sessionId)) {
    return session.name || t("chat:chatTabName", { index: index + 1 });
  }
  return session.kind === "config" ? t("chat:configurationChatTab") : t("chat:newChatTab");
}

function ConnectedHistoryRow({
  session,
  name,
  isActive,
  onSelect,
  onDeleteOrDiscard,
  onRename,
}: {
  session: QuickChatSession;
  name: string;
  isActive: boolean;
  onSelect: () => void;
  onDeleteOrDiscard: () => void;
  onRename: (name: string) => void;
}) {
  const isSetup = isQuickChatSetupSessionId(session.sessionId);
  const unseen = useAppStore((s) =>
    selectAssistantReplyUnread(s, session.workspaceId, session.sessionId, session.taskId),
  );
  const isWorking = useAppStore((state) =>
    selectQuickChatSessionIsWorking(state, session.sessionId),
  );
  return (
    <QuickChatHistoryRow
      name={name}
      isActive={isActive}
      isSetup={isSetup}
      isWorking={!isSetup && isWorking}
      unseen={unseen}
      kind={session.kind}
      tabReference={isSetup ? undefined : conversationTabReference(session.sessionId)}
      onActivate={onSelect}
      onDeleteOrDiscard={onDeleteOrDiscard}
      onRename={onRename}
    />
  );
}

export type QuickChatHistoryListProps = {
  setupSessions: QuickChatSession[];
  persistedSessions: QuickChatSession[];
  activeSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onDeleteOrDiscard: (sessionId: string) => void;
  onRename: (sessionId: string, name: string) => void;
  onNewChat: () => void;
};

export function QuickChatHistoryList({
  setupSessions,
  persistedSessions,
  activeSessionId,
  onSelectSession,
  onDeleteOrDiscard,
  onRename,
  onNewChat,
}: QuickChatHistoryListProps) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeSessionId || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>("[data-quick-chat-active]");
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [activeSessionId]);

  const isEmpty = setupSessions.length === 0 && persistedSessions.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 p-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onNewChat}
          data-testid="quick-chat-sidebar-new-chat"
          className="h-8 w-full cursor-pointer justify-start gap-2 text-xs max-md:min-h-11 pointer-coarse:min-h-11"
        >
          <IconPlus className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{t("chat:newChatTab")}</span>
        </Button>
      </div>
      <div
        ref={listRef}
        data-testid="quick-chat-history-list"
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain px-2 pb-2"
      >
        {setupSessions.map((session, index) => (
          <ConnectedHistoryRow
            key={session.sessionId || `setup-${index}`}
            session={session}
            name={quickChatDisplayName(t, session, index)}
            isActive={session.sessionId === activeSessionId}
            onSelect={() => onSelectSession(session.sessionId)}
            onDeleteOrDiscard={() => onDeleteOrDiscard(session.sessionId)}
            onRename={(nextName) => onRename(session.sessionId, nextName)}
          />
        ))}
        {persistedSessions.map((session, index) => (
          <ConnectedHistoryRow
            key={session.sessionId}
            session={session}
            name={quickChatDisplayName(t, session, index)}
            isActive={session.sessionId === activeSessionId}
            onSelect={() => onSelectSession(session.sessionId)}
            onDeleteOrDiscard={() => onDeleteOrDiscard(session.sessionId)}
            onRename={(nextName) => onRename(session.sessionId, nextName)}
          />
        ))}
        {isEmpty && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground">
            {t("chat:noConversationsYet")}
          </p>
        )}
      </div>
    </div>
  );
}

type QuickChatHistorySidebarProps = QuickChatHistoryListProps & {
  variant: "inline" | "overlay";
  onDismissOverlay?: () => void;
};

export function QuickChatHistorySidebar({
  variant,
  onDismissOverlay,
  ...listProps
}: QuickChatHistorySidebarProps) {
  const { t } = useTranslation();
  const guardPredicate = useCallback(() => {
    if (variant !== "overlay" || !onDismissOverlay) return false;
    onDismissOverlay();
    return true;
  }, [onDismissOverlay, variant]);

  useClarificationEscapeGuard(guardPredicate);

  const sidebar = (
    <aside
      aria-label={t("chat:conversations")}
      data-testid="quick-chat-history-sidebar"
      data-sidebar-variant={variant}
      className={cn(
        "flex min-h-0 flex-col border-r bg-muted/20",
        variant === "inline"
          ? "w-[220px] shrink-0"
          : "absolute inset-y-0 left-0 z-20 w-[240px] max-w-[82%] bg-popover shadow-lg",
      )}
    >
      <QuickChatHistoryList {...listProps} />
    </aside>
  );

  if (variant === "inline") return sidebar;

  return (
    <>
      <div
        aria-hidden="true"
        data-testid="quick-chat-history-backdrop"
        className="absolute inset-0 z-10 bg-black/20"
        onClick={onDismissOverlay}
      />
      {sidebar}
    </>
  );
}
