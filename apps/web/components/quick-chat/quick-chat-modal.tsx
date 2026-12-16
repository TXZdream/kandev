"use client";

import { useEffect, memo, useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { usePanelFocus } from "./use-panel-focus";
import { useAppStore } from "@/components/state-provider";
import { isQuickChatSetupSessionId } from "@/lib/state/slices/ui/quick-chat-session";
import { ConfigChatSessionBar } from "@/components/config-chat/config-chat-session-bar";
import { QuickChatDeleteDialog } from "./quick-chat-delete-dialog";
import { QuickChatSessionView } from "./quick-chat-session-view";
import { QuickChatSetup } from "./quick-chat-setup";
import { useTodayDraft } from "@/hooks/domains/today-inbox/use-today-draft";
import { useQuickChatSetupSeedRevision } from "./use-quick-chat-setup-seed";
import { QuickChatHeader } from "./quick-chat-header";
import { QuickChatHistoryDrawer } from "./quick-chat-history-drawer";
import { QuickChatHistorySidebar, quickChatDisplayName } from "./quick-chat-history-sidebar";
import { sortQuickChatHistory } from "./quick-chat-history-order";
import { useQuickChatModal } from "./use-quick-chat-modal";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import {
  useAssistantPresentation,
  useAssistantPanelSurface,
} from "@/components/assistant/assistant-panel-host";
import {
  ClarificationEscapeGuardProvider,
  markEscapeClaimedByDialog,
  type ClarificationEscapePredicate,
  type ClarificationEscapeGuardRegistry,
} from "@/hooks/use-clarification-escape-guard";
import { useConfigChat } from "@/components/config-chat/use-config-chat";
import {
  MobileConfirmationHost,
  MobileConfirmationHostBody,
} from "@/components/confirmation/mobile-confirmation-host";
import type { QuickChatInitialPrompt } from "@/lib/state/slices/ui/types";
import { useQuickChatSetupDraft } from "./use-quick-chat-setup-draft";
import { useQuickChatCreation, type QuickChatCreationActions } from "./use-quick-chat-creation";
import type { DeleteTaskParams } from "@/lib/api/domains/kanban-api";

type QuickChatModalProps = {
  workspaceId: string;
};

type QuickChatContentProps = {
  workspaceId: string;
  configChat: ReturnType<typeof useConfigChat>;
  quickChat: ReturnType<typeof useQuickChatModal>;
  setQuickChatInitialPrompt: (sessionId: string, prompt?: QuickChatInitialPrompt) => void;
  setupDraft: ReturnType<typeof useQuickChatSetupDraft> & { seedRevision: number };
  creationActions: QuickChatCreationActions;
  discardSetupDraft: () => void;
  onCloseModal: () => void;
  onRegisterSetupDiscard: (discard: () => void) => () => void;
};

type QuickChatActiveContentProps = Omit<
  QuickChatContentProps,
  "discardSetupDraft" | "onCloseModal"
>;

type QuickChatModalShellProps = QuickChatContentProps & {
  isOpen: boolean;
  sessionToDelete: ReturnType<typeof useQuickChatModal>["sessionToClose"];
  onDeleteDialogOpenChange: (open: boolean) => void;
  onConfirmDelete: (options: DeleteTaskParams) => void;
};

const WIDE_SIDEBAR_BREAKPOINT_PX = 760;

function useHistoryLayout(panelWidth: number, isMobile: boolean, expanded: boolean) {
  const isWide = !isMobile && (expanded || panelWidth >= WIDE_SIDEBAR_BREAKPOINT_PX);
  const [inlineOpen, setInlineOpen] = useState(true);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (isWide || isMobile) setOverlayOpen(false);
    if (!isMobile) setDrawerOpen(false);
  }, [isMobile, isWide]);

  let historyOpen = overlayOpen;
  if (isMobile) historyOpen = drawerOpen;
  else if (isWide) historyOpen = inlineOpen;
  const toggleHistory = useCallback(() => {
    if (isMobile) setDrawerOpen((open) => !open);
    else if (isWide) setInlineOpen((open) => !open);
    else setOverlayOpen((open) => !open);
  }, [isMobile, isWide]);

  return {
    isWide,
    showInlineSidebar: isWide && inlineOpen,
    showOverlaySidebar: !isMobile && !isWide && overlayOpen,
    drawerOpen,
    setDrawerOpen,
    setOverlayOpen,
    historyOpen,
    toggleHistory,
  };
}

function QuickChatContent({
  workspaceId,
  configChat,
  quickChat,
  setQuickChatInitialPrompt,
  setupDraft,
  creationActions,
  discardSetupDraft,
  onCloseModal,
  onRegisterSetupDiscard,
  panelWidth,
}: QuickChatContentProps & { panelWidth: number }) {
  const { t } = useTranslation();
  const { isMobile } = useResponsiveBreakpoint();
  const host = useAssistantPresentation();
  const layout = useHistoryLayout(panelWidth, isMobile, Boolean(host?.expanded));

  const fallbackOrder = useMemo(
    () => sortQuickChatHistory(quickChat.sessions, {}, {}),
    [quickChat.sessions],
  );
  const setupSessions = quickChat.setupSessions ?? fallbackOrder.setupSessions;
  const persistedSessions = quickChat.persistedSessions ?? fallbackOrder.persistedSessions;

  const activeTitle = useMemo(() => {
    if (!quickChat.activeSession) return t("common:commandQuickChat");
    const index = persistedSessions.findIndex(
      (item) => item.sessionId === quickChat.activeSession?.sessionId,
    );
    return quickChatDisplayName(t, quickChat.activeSession, Math.max(0, index));
  }, [persistedSessions, quickChat.activeSession, t]);

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      quickChat.setActiveQuickChatSession(sessionId);
      layout.setOverlayOpen(false);
    },
    [layout.setOverlayOpen, quickChat],
  );

  const handleDeleteOrDiscard = useCallback(
    (sessionId: string) => {
      if (sessionId === quickChat.activeSessionId && isQuickChatSetupSessionId(sessionId)) {
        discardSetupDraft();
      }
      quickChat.handleCloseTab(sessionId);
    },
    [discardSetupDraft, quickChat],
  );

  const handleNewChat = useCallback(() => {
    layout.setOverlayOpen(false);
    if (quickChat.activeSessionId && isQuickChatSetupSessionId(quickChat.activeSessionId)) {
      return;
    }
    quickChat.handleNewChat();
  }, [layout.setOverlayOpen, quickChat]);

  const historyProps = {
    setupSessions,
    persistedSessions,
    activeSessionId: quickChat.activeSessionId,
    onSelectSession: handleSelectSession,
    onDeleteOrDiscard: handleDeleteOrDiscard,
    onRename: quickChat.handleRename,
    onNewChat: handleNewChat,
  };

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden">
      {layout.showInlineSidebar && <QuickChatHistorySidebar variant="inline" {...historyProps} />}
      {layout.showOverlaySidebar && (
        <QuickChatHistorySidebar
          variant="overlay"
          onDismissOverlay={() => layout.setOverlayOpen(false)}
          {...historyProps}
        />
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <QuickChatHeader
          activeTitle={activeTitle}
          historyOpen={layout.historyOpen}
          onToggleHistory={layout.toggleHistory}
          onNewChat={handleNewChat}
          onCloseModal={onCloseModal}
        />
        <QuickChatActiveContent
          workspaceId={workspaceId}
          configChat={configChat}
          quickChat={quickChat}
          setQuickChatInitialPrompt={setQuickChatInitialPrompt}
          setupDraft={setupDraft}
          creationActions={creationActions}
          onRegisterSetupDiscard={onRegisterSetupDiscard}
        />
      </div>
      {isMobile && (
        <QuickChatHistoryDrawer
          open={layout.drawerOpen}
          onOpenChange={layout.setDrawerOpen}
          {...historyProps}
        />
      )}
    </div>
  );
}

function QuickChatActiveContent({
  workspaceId,
  configChat,
  quickChat,
  setQuickChatInitialPrompt,
  setupDraft,
  creationActions,
  onRegisterSetupDiscard,
}: QuickChatActiveContentProps) {
  const canCreateConfigurationChat = !quickChat.sessions.some(
    (session) => session.kind === "config" && !isQuickChatSetupSessionId(session.sessionId),
  );

  if (quickChat.pendingQuickChatOpen) return <QuickChatSelectionLoading />;

  return (
    <QuickChatConversationContent
      workspaceId={workspaceId}
      configChat={configChat}
      quickChat={quickChat}
      setQuickChatInitialPrompt={setQuickChatInitialPrompt}
      setupDraft={setupDraft}
      creationActions={creationActions}
      onRegisterSetupDiscard={onRegisterSetupDiscard}
      canCreateConfigurationChat={canCreateConfigurationChat}
    />
  );
}

function QuickChatSelectionLoading() {
  const { t } = useTranslation();
  return (
    <div
      aria-live="polite"
      className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground"
      data-testid="quick-chat-selection-loading"
    >
      {t("common:loading")}
    </div>
  );
}

function QuickChatConversationContent({
  workspaceId,
  configChat,
  quickChat,
  setQuickChatInitialPrompt,
  setupDraft,
  creationActions,
  onRegisterSetupDiscard,
  canCreateConfigurationChat,
}: QuickChatActiveContentProps & { canCreateConfigurationChat: boolean }) {
  if (!quickChat.activeSessionId || !quickChat.activeSession) return null;
  const setupKind = isQuickChatSetupSessionId(quickChat.activeSession.sessionId)
    ? quickChat.activeSession.kind
    : null;
  if (!quickChat.activeSessionNeedsAgent) {
    return (
      <>
        {quickChat.activeSession.kind === "config" && !setupKind && (
          <ConfigChatSessionBar
            session={quickChat.activeSession}
            busy={configChat.isStarting || configChat.restartBlocked}
            error={configChat.restartBlocked ? null : configChat.error}
            onRestart={(session) => void configChat.restartSession(session)}
          />
        )}
        <QuickChatSessionView
          hideStartupRows
          session={quickChat.activeSession}
          onInitialPromptAttempted={() => {
            const sessionId = quickChat.activeSessionId!;
            setQuickChatInitialPrompt(sessionId, undefined);
            const pending = setupDraft.pendingCreation;
            if (pending?.sessionId === sessionId)
              setupDraft.updatePendingCreation(pending.creationId, { messageAttempted: true });
          }}
        />
      </>
    );
  }
  if (setupKind) {
    return (
      <QuickChatSetup
        key={`${workspaceId}:${quickChat.setupKey}:${setupDraft.seedRevision}`}
        workspaceId={workspaceId}
        kind={setupKind}
        canCreateConfigurationChat={canCreateConfigurationChat}
        defaultConfigProfileId={configChat.defaultProfileId}
        pendingAgentId={quickChat.pendingAgentId}
        configurationStarting={configChat.isStarting}
        configurationError={configChat.error}
        quickChatError={quickChat.setupError}
        pendingCreation={creationActions.pending}
        checkingCreation={creationActions.checking}
        onCheckCreation={() => creationActions.check()}
        onRetryCreation={() => creationActions.retry()}
        onDeleteCreation={(options) => creationActions.remove(options)}
        draft={setupDraft.draft}
        onDraftChange={setupDraft.update}
        onStartQuickChat={creationActions.start}
        onStartConfigChat={async (agentId, payload) => {
          const sessionId = await configChat.startSession(agentId, payload, {
            setupSessionId: quickChat.activeSessionId ?? undefined,
          });
          if (sessionId) setupDraft.clear(false);
          return Boolean(sessionId);
        }}
        onKindChange={quickChat.handleSetupKindChange}
        onDiscardDraft={() => {
          if (!setupDraft.pendingCreation) setupDraft.clear(false);
        }}
        onRegisterDiscard={onRegisterSetupDiscard}
      />
    );
  }
  return null;
}

type EscapeContentProps = { onEscapeKeyDown?: (event: KeyboardEvent) => void };

// A phone keyboard can shrink only the visual viewport, leaving fixed panels behind it.
function usePhoneKeyboard(frame: HTMLElement | null, expand?: (value: boolean) => void) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!frame || !viewport || !expand) return;
    function reset() {
      frame?.style.removeProperty("height");
      frame?.style.removeProperty("top");
    }
    const update = () => {
      if (
        window.innerWidth >= 768 ||
        viewport.scale !== 1 ||
        viewport.height >= window.innerHeight * 0.8
      ) {
        reset();
        return;
      }
      if (!frame.contains(document.activeElement)) return;
      expand(true);
      frame.style.height = viewport.height + "px";
      frame.style.top = viewport.offsetTop + "px";
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      reset();
    };
  }, [frame, expand]);
}

function usePanelMeasuredWidth(frame: HTMLElement | null): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!frame) return;
    const measure = () => setWidth(frame.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [frame]);
  return width;
}

/**
 * Escape is decided in the capture phase: the editor prevents the default of
 * every Escape, so a bubbling handler cannot tell whether an inner layer used it.
 * Inner layers register a guard and act on the same event while it bubbles.
 */
function QuickChatPanelFrame({
  contentProps,
  guards,
  onClose,
  children,
}: {
  contentProps: EscapeContentProps & {
    "aria-labelledby"?: string;
    "aria-describedby"?: string;
    style?: React.CSSProperties;
  };
  guards: Map<string, ClarificationEscapePredicate>;
  onClose: () => void;
  children: (panelWidth: number) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  const panelWidth = usePanelMeasuredWidth(frame);
  usePanelFocus(frame);
  const host = useAssistantPresentation();
  usePhoneKeyboard(frame, host?.setExpanded);
  const { onEscapeKeyDown: _escape, ...ariaProps } = contentProps;
  return (
    <section
      ref={setFrame}
      role="dialog"
      aria-label={ariaProps["aria-labelledby"] ? undefined : t("common:commandQuickChat")}
      {...ariaProps}
      tabIndex={-1}
      data-testid="quick-chat-panel"
      className="conversation-paper-frame relative flex h-full min-h-0 flex-col gap-0 pt-safe pb-safe outline-none"
      onKeyDownCapture={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (!event.currentTarget.contains(event.target as Node)) return;
        const claimed = handleQuickChatEscape(event.nativeEvent, contentProps, guards);
        event.preventDefault();
        if (claimed) return;
        host?.setExpanded(false);
        onClose();
      }}
    >
      {children(panelWidth)}
    </section>
  );
}

function QuickChatModalShell({
  workspaceId,
  configChat,
  quickChat,
  setQuickChatInitialPrompt,
  setupDraft,
  creationActions,
  discardSetupDraft,
  onCloseModal,
  onRegisterSetupDiscard,
  isOpen,
  sessionToDelete,
  onDeleteDialogOpenChange,
  onConfirmDelete,
}: QuickChatModalShellProps) {
  const escapeGuardsRef = useRef(new Map<string, ClarificationEscapePredicate>());
  const escapeGuardRegistry = useMemo<ClarificationEscapeGuardRegistry>(
    () => ({
      register: (id, predicate) => escapeGuardsRef.current.set(id, predicate),
      unregister: (id) => escapeGuardsRef.current.delete(id),
    }),
    [],
  );
  const slot = useAssistantPanelSurface("chat", isOpen, onCloseModal);
  return (
    <ClarificationEscapeGuardProvider value={escapeGuardRegistry}>
      <MobileConfirmationHost open={isOpen} key={workspaceId}>
        {({ contentProps }) =>
          isOpen && slot
            ? createPortal(
                <QuickChatPanelFrame
                  contentProps={contentProps}
                  guards={escapeGuardsRef.current}
                  onClose={onCloseModal}
                >
                  {(panelWidth) => (
                    <MobileConfirmationHostBody>
                      <QuickChatContent
                        workspaceId={workspaceId}
                        configChat={configChat}
                        quickChat={quickChat}
                        setQuickChatInitialPrompt={setQuickChatInitialPrompt}
                        setupDraft={setupDraft}
                        creationActions={creationActions}
                        discardSetupDraft={discardSetupDraft}
                        onCloseModal={onCloseModal}
                        onRegisterSetupDiscard={onRegisterSetupDiscard}
                        panelWidth={panelWidth}
                      />
                    </MobileConfirmationHostBody>
                  )}
                </QuickChatPanelFrame>,
                slot,
              )
            : null
        }
      </MobileConfirmationHost>
      <QuickChatDeleteDialog
        sessionToDelete={sessionToDelete}
        taskId={quickChat.taskIdToClose}
        onOpenChange={onDeleteDialogOpenChange}
        onConfirm={onConfirmDelete}
      />
    </ClarificationEscapeGuardProvider>
  );
}

/** Returns true when an inner layer claimed Escape, so the panel stays open. */
function handleQuickChatEscape(
  event: KeyboardEvent,
  contentProps: EscapeContentProps,
  guards: Map<string, ClarificationEscapePredicate>,
): boolean {
  if (contentProps.onEscapeKeyDown) {
    contentProps.onEscapeKeyDown(event);
    return true;
  }
  for (const test of guards.values()) {
    if (test(event)) {
      markEscapeClaimedByDialog(event);
      return true;
    }
  }
  return false;
}

function useLegacyTodayDraft(
  workspaceId: string,
  draft: ReturnType<typeof useQuickChatSetupDraft>,
  setup: boolean,
) {
  const [goal, clear] = useTodayDraft(workspaceId);
  const seed = useAppStore((s) => s.seedQuickChatSetup);
  useEffect(() => {
    if (!setup || !goal || draft.draft.message || draft.pendingCreation) return;
    seed(workspaceId, goal);
    clear("");
  }, [clear, draft.draft.message, draft.pendingCreation, goal, seed, setup, workspaceId]);
}

export const QuickChatModal = memo(function QuickChatModal({ workspaceId }: QuickChatModalProps) {
  const configChat = useConfigChat(workspaceId);
  const setupDraftUserId = useAppStore((state) => state.auth?.user?.id ?? "local");
  const storedSetupDraft = useQuickChatSetupDraft(workspaceId, setupDraftUserId);
  const seedRevision = useQuickChatSetupSeedRevision(workspaceId, storedSetupDraft.update);
  const setupDraft = { ...storedSetupDraft, seedRevision };
  const setQuickChatInitialPrompt = useAppStore((state) => state.setQuickChatInitialPrompt);
  const setupDiscardRef = useRef<(() => void) | null>(null);
  const registerSetupDiscard = useCallback((discard: () => void) => {
    setupDiscardRef.current = discard;
    return () => {
      if (setupDiscardRef.current === discard) setupDiscardRef.current = null;
    };
  }, []);
  const discardSetupDraft = useCallback(() => {
    if (setupDraft.pendingCreation) return;
    if (setupDiscardRef.current) setupDiscardRef.current();
    else setupDraft.clear(true);
  }, [setupDraft.clear, setupDraft.pendingCreation]);
  const quickChat = useQuickChatModal(workspaceId, configChat.reset);
  useLegacyTodayDraft(
    workspaceId,
    storedSetupDraft,
    quickChat.isOpen &&
      quickChat.activeSessionNeedsAgent &&
      quickChat.activeSession?.kind === "chat",
  );
  const creationActions = useQuickChatCreation({
    workspaceId,
    userId: setupDraftUserId,
    quickChat,
    setupDraft,
  });
  const onCloseModal = useCallback(
    () => quickChat.handleOpenChange(false),
    [quickChat.handleOpenChange],
  );
  const onDeleteDialogOpenChange = useCallback(
    (open: boolean) => !open && quickChat.setSessionToClose(null),
    [quickChat.setSessionToClose],
  );
  return (
    <QuickChatModalShell
      workspaceId={workspaceId}
      configChat={configChat}
      quickChat={quickChat}
      setQuickChatInitialPrompt={setQuickChatInitialPrompt}
      setupDraft={setupDraft}
      creationActions={creationActions}
      discardSetupDraft={discardSetupDraft}
      onCloseModal={onCloseModal}
      onRegisterSetupDiscard={registerSetupDiscard}
      isOpen={quickChat.isOpen}
      sessionToDelete={quickChat.sessionToClose}
      onDeleteDialogOpenChange={onDeleteDialogOpenChange}
      onConfirmDelete={quickChat.handleConfirmClose}
    />
  );
});
