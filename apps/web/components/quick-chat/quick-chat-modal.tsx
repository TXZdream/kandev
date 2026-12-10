"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import dynamic from "@/lib/routing/client-dynamic";
import { useAppStore } from "@/components/state-provider";
import { isQuickChatSetupSessionId } from "@/lib/state/slices/ui/quick-chat-session";
import { ConfigChatSessionBar } from "@/components/config-chat/config-chat-session-bar";
import { QuickChatDeleteDialog } from "./quick-chat-delete-dialog";
import { QuickChatSessionView } from "./quick-chat-session-view";
import { QuickChatSetup } from "./quick-chat-setup";
import { useQuickChatSetupSeedRevision } from "./use-quick-chat-setup-seed";
import { QuickChatTabs } from "./quick-chat-tab-strip";
import { useQuickChatModal } from "./use-quick-chat-modal";
import { useAssistantPanelSurface } from "@/components/assistant/assistant-panel-host";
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

const QuickTerminalTabView = dynamic(
  () => import("./quick-terminal-tab-view").then((module) => module.QuickTerminalTabView),
  { ssr: false },
);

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
}: QuickChatContentProps) {
  return (
    <>
      <QuickChatTabs
        sessions={quickChat.sessions}
        terminalTabs={quickChat.terminalTabs}
        activeKind={quickChat.activeKind}
        activeSessionId={quickChat.activeSessionId}
        activeTerminalTabId={quickChat.activeTerminalTabId}
        onTabChange={quickChat.setActiveQuickChatSession}
        onTabClose={(sessionId) => {
          if (
            quickChat.activeKind === "conversation" &&
            sessionId === quickChat.activeSessionId &&
            isQuickChatSetupSessionId(sessionId)
          ) {
            discardSetupDraft();
          }
          quickChat.handleCloseTab(sessionId);
        }}
        onNewChat={() => {
          if (
            quickChat.activeKind === "conversation" &&
            quickChat.activeSessionId &&
            isQuickChatSetupSessionId(quickChat.activeSessionId)
          ) {
            discardSetupDraft();
          }
          quickChat.handleNewChat();
        }}
        onNewTerminal={quickChat.handleNewTerminal}
        onTerminalActivate={quickChat.handleActivateTerminal}
        onTerminalClose={quickChat.handleCloseTerminal}
        onRename={quickChat.handleRename}
        onCloseModal={onCloseModal}
        tabOrderSyncError={quickChat.tabOrderSyncError}
        tabOrder={quickChat.tabOrder}
        onTabOrderChange={quickChat.persistTabOrder}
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
    </>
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
    <>
      <QuickChatTerminalContent quickChat={quickChat} />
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
    </>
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

function QuickChatTerminalContent({
  quickChat,
}: {
  quickChat: QuickChatContentProps["quickChat"];
}) {
  if (quickChat.activeKind !== "terminal" || !quickChat.activeTerminalTab) return null;
  const tab = quickChat.activeTerminalTab;
  const recovery = quickChat.terminalRecoveryByTab[tab.tabId];
  return (
    <QuickTerminalTabView
      key={tab.tabId}
      tab={tab}
      recoveryGeneration={recovery?.generation ?? 0}
      recoveryPhase={recovery?.phase}
      recoveryClosing={recovery?.closing}
      onRecover={() => quickChat.handleRecoverTerminal(tab.tabId)}
      onStateChange={(state) =>
        quickChat.handleTerminalStateChange(tab.tabId, state, recovery?.generation ?? 0)
      }
      onDescriptorReady={(descriptor) =>
        quickChat.handleTerminalDescriptorReady(tab.tabId, descriptor, recovery?.generation ?? 0)
      }
    />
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
  if (
    quickChat.activeKind !== "conversation" ||
    !quickChat.activeSessionId ||
    !quickChat.activeSession
  ) {
    return null;
  }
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
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!frame || frame.contains(document.activeElement)) return;
    const target = frame.querySelector<HTMLElement>("textarea, [contenteditable='true'], input");
    (target ?? frame).focus({ preventScroll: true });
  }, [frame]);
  const { onEscapeKeyDown: _escape, ...ariaProps } = contentProps;
  return (
    <section
      ref={setFrame}
      role="dialog"
      aria-label={ariaProps["aria-labelledby"] ? undefined : t("common:commandQuickChat")}
      {...ariaProps}
      tabIndex={-1}
      data-testid="quick-chat-panel"
      className="quick-chat-dialog flex h-full min-h-0 flex-col gap-0 pt-safe pb-safe outline-none"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        if (!handleQuickChatEscape(event.nativeEvent, contentProps, guards)) onClose();
      }}
    >
      {children}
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
                    />
                  </MobileConfirmationHostBody>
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
  const quickChat = useQuickChatModal(workspaceId, configChat.reset, discardSetupDraft);
  const creationActions = useQuickChatCreation({
    workspaceId,
    userId: setupDraftUserId,
    quickChat,
    setupDraft,
  });
  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open) discardSetupDraft();
      quickChat.handleOpenChange(open);
    },
    [discardSetupDraft, quickChat.handleOpenChange],
  );
  const onCloseModal = useCallback(() => handleOpenChange(false), [handleOpenChange]);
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
