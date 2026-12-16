import { useCallback, useState } from "react";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  useClarificationEscapeGuard,
  wasEscapeClaimedByDialog,
} from "@/hooks/use-clarification-escape-guard";
import { ResetContextButton } from "@/components/task/chat/reset-context-button";
import { TooltipProvider } from "@kandev/ui/tooltip";
import { getChatDraftText, setChatDraftText } from "@/lib/local-storage";

const setQuickChatInitialPrompt = vi.fn();
const quickChatSessionItems: Record<string, { state: string; task_id: string }> = {};
const quickChatPrepareProgress: Record<string, { status: string }> = {};
const persistTabOrder = vi.fn();
const handleOpenChange = vi.fn();
const handleNewChat = vi.fn();
const escapeEvents: KeyboardEvent[] = [];
const CHAT_NAME = "Chat one";
const WORKSPACE_ID = "ws-1";
const SECOND_CHAT_NAME = "Chat two";
const TOGGLE_ESCAPE_GUARD_TESTID = "toggle-escape-guard";
const HISTORY_SIDEBAR_TESTID = "quick-chat-history-sidebar";
const HISTORY_TOGGLE_TESTID = "quick-chat-history-toggle";
const responsiveMock = vi.hoisted(() => ({ isFinePointer: true, isMobile: false }));

vi.mock("@/hooks/use-responsive-breakpoint", () => ({
  useResponsiveBreakpoint: () => responsiveMock,
}));

vi.mock("@/components/state-provider", () => ({
  useAppStore: (
    selector: (state: {
      setQuickChatInitialPrompt: typeof setQuickChatInitialPrompt;
      taskSessions: { items: typeof quickChatSessionItems };
      prepareProgress: { bySessionId: typeof quickChatPrepareProgress };
    }) => unknown,
  ) =>
    selector({
      setQuickChatInitialPrompt,
      clearContextWindow: vi.fn(),
      taskSessions: { items: quickChatSessionItems },
      prepareProgress: { bySessionId: quickChatPrepareProgress },
    }),
}));

vi.mock("@kandev/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({
    children,
    onSelect,
    ...props
  }: {
    children: React.ReactNode;
    onSelect?: () => void;
    [key: string]: unknown;
  }) => (
    <button type="button" {...props} onClick={() => onSelect?.()}>
      {children}
    </button>
  ),
}));

vi.mock("@/components/config-chat/use-config-chat", () => ({
  useConfigChat: () => ({
    defaultProfileId: null,
    isStarting: false,
    error: null,
    reset: vi.fn(),
    startSession: vi.fn(),
  }),
}));

vi.mock("./quick-chat-delete-dialog", () => ({
  QuickChatDeleteDialog: () => null,
}));

function EscapeGuardProbe() {
  const [guarded, setGuarded] = useState(false);
  // A stand-in for a real handled/in-scope/unmodified Escape: the toggle
  // simulates whichever widget-side condition (enabled, target-in-scope, no
  // modifier) is currently true, and the dialog must consult the predicate
  // itself rather than a value it derived some other way. Memoized like a
  // real caller (e.g. clarification-input-overlay.tsx's useEscapeGuardRegistration)
  // must -- an inline closure would be a fresh reference every render, and the
  // hook's effect re-running every render would re-register in a loop.
  const predicate = useCallback(() => guarded, [guarded]);
  useClarificationEscapeGuard(predicate);
  return (
    <div data-testid="quick-chat-session-view">
      <TooltipProvider>
        <ResetContextButton sessionId="chat-1" presentation="mobile" />
      </TooltipProvider>
      <button
        type="button"
        data-testid={TOGGLE_ESCAPE_GUARD_TESTID}
        onClick={() => setGuarded((current) => !current)}
      />
    </div>
  );
}
vi.mock("./quick-chat-session-view", () => ({
  QuickChatSessionView: () => <EscapeGuardProbe />,
}));
vi.mock("./quick-chat-setup", () => ({
  QuickChatSetup: () => <div data-testid="quick-chat-setup" />,
}));
const useQuickChatModalMock = vi.fn(() => defaultQuickChatModalState);
vi.mock("./use-quick-chat-modal", () => ({
  useQuickChatModal: () => useQuickChatModalMock(),
}));

it("hosts phone context reset inside Quick Chat without another modal", async () => {
  responsiveMock.isMobile = true;
  useQuickChatModalMock.mockReturnValue({
    ...defaultQuickChatModalState,
    activeSessionNeedsAgent: false,
  });
  renderModal();
  const trigger = screen.getByTestId("reset-context-button");
  fireEvent.click(trigger);
  const confirmation = await screen.findByTestId("mobile-action-confirmation");
  expect(document.querySelector('[data-slot="drawer-content"]')).toBeNull();
  expect(trigger.closest('[aria-hidden="true"][inert]')).toBeTruthy();
  fireEvent.click(within(confirmation).getByRole("button", { name: "Back" }));
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  responsiveMock.isMobile = false;
});

const defaultQuickChatModalState = {
  isOpen: true,
  sessions: [
    { sessionId: "chat-1", workspaceId: WORKSPACE_ID, kind: "chat", name: CHAT_NAME },
    { sessionId: "chat-2", workspaceId: WORKSPACE_ID, kind: "chat", name: SECOND_CHAT_NAME },
  ],
  activeSessionId: "chat-1",
  activeSession: {
    sessionId: "chat-1",
    workspaceId: WORKSPACE_ID,
    kind: "chat",
    name: CHAT_NAME,
  },
  sessionToClose: null,
  setupKey: 0,
  activeSessionNeedsAgent: true,
  pendingAgentId: null,
  setActiveQuickChatSession: vi.fn(),
  setSessionToClose: vi.fn(),
  handleOpenChange,
  handleNewChat,
  handleSetupKindChange: vi.fn(),
  handleSelectAgent: vi.fn(),
  handleCloseTab: vi.fn(),
  handleConfirmClose: vi.fn(),
  handleRename: vi.fn(),
  tabOrder: ["conversation:chat-1", "conversation:chat-2"],
  persistTabOrder,
  tabOrderSyncError: null,
};

import { QuickChatModal } from "./quick-chat-modal";
import {
  AssistantPanel,
  AssistantPanelProvider,
} from "@/components/assistant/assistant-panel-host";

function renderModal() {
  return render(
    <AssistantPanelProvider>
      <AssistantPanel>{null}</AssistantPanel>
      <QuickChatModal workspaceId={WORKSPACE_ID} />
    </AssistantPanelProvider>,
  );
}

function fireEscape() {
  const panel = screen.getByTestId("quick-chat-panel");
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  escapeEvents.push(event);
  fireEvent(panel, event);
  return event;
}

afterEach(() => {
  responsiveMock.isMobile = false;
  cleanup();
  sessionStorage.clear();
  for (const key of Object.keys(quickChatSessionItems)) delete quickChatSessionItems[key];
  for (const key of Object.keys(quickChatPrepareProgress)) delete quickChatPrepareProgress[key];
  vi.clearAllMocks();
  escapeEvents.length = 0;
  useQuickChatModalMock.mockReset();
  useQuickChatModalMock.mockReturnValue(defaultQuickChatModalState);
  responsiveMock.isFinePointer = true;
});

describe("QuickChatModal history sidebar and header", () => {
  it("renders a compact header with collapsible left history sidebar and new-chat control", () => {
    renderModal();

    expect(screen.getByTestId("quick-chat-panel")).toBeTruthy();
    expect(screen.getByTestId("quick-chat-header")).toBeTruthy();
    expect(screen.queryByTestId(HISTORY_SIDEBAR_TESTID)).toBeNull();

    // Open overlay sidebar in narrow split mode
    fireEvent.click(screen.getByTestId(HISTORY_TOGGLE_TESTID));
    expect(screen.getByTestId(HISTORY_SIDEBAR_TESTID).dataset.sidebarVariant).toBe("overlay");
    expect(screen.getAllByTestId("quick-chat-history-row")).toHaveLength(2);

    fireEvent.click(screen.getByTestId("quick-chat-new-agent"));
    expect(handleNewChat).toHaveBeenCalledOnce();
  });

  it("expands the left history sidebar inline in fullscreen and closes on a single Escape", () => {
    renderModal();

    fireEvent.click(screen.getByTestId("assistant-size"));
    expect(screen.getByTestId(HISTORY_SIDEBAR_TESTID).dataset.sidebarVariant).toBe("inline");

    fireEscape();
    expect(handleOpenChange).toHaveBeenCalledTimes(1);
    expect(handleOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes the narrow overlay sidebar on first Escape before closing the panel", () => {
    renderModal();

    fireEvent.click(screen.getByTestId(HISTORY_TOGGLE_TESTID));
    expect(screen.getByTestId(HISTORY_SIDEBAR_TESTID)).toBeTruthy();

    fireEscape();
    expect(screen.queryByTestId(HISTORY_SIDEBAR_TESTID)).toBeNull();
    expect(handleOpenChange).not.toHaveBeenCalled();

    fireEscape();
    expect(handleOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows a spinner only for working persisted conversation rows", () => {
    quickChatSessionItems["chat-1"] = { state: "RUNNING", task_id: "task-1" };
    quickChatSessionItems["quick-chat-setup:ws-1:chat"] = {
      state: "RUNNING",
      task_id: "task-setup",
    };
    useQuickChatModalMock.mockReturnValue({
      ...defaultQuickChatModalState,
      activeSessionNeedsAgent: false,
      sessions: [
        defaultQuickChatModalState.sessions[0],
        { sessionId: "quick-chat-setup:ws-1:chat", workspaceId: WORKSPACE_ID, kind: "chat" },
      ],
    });

    renderModal();
    fireEvent.click(screen.getByTestId(HISTORY_TOGGLE_TESTID));

    const rows = screen.getAllByTestId("quick-chat-history-row");
    expect(rows[0].querySelector('[role="status"]')).toBeNull();
    expect(within(rows[1]).getByRole("status", { name: "Loading" })).toBeTruthy();
  });

  it("does not leave the previous content interactive during a pending selection", () => {
    useQuickChatModalMock.mockReturnValue({
      ...defaultQuickChatModalState,
      pendingQuickChatOpen: true,
    });

    renderModal();

    expect(screen.getByTestId("quick-chat-selection-loading")).toBeTruthy();
    expect(screen.queryByTestId("quick-chat-setup")).toBeNull();
    expect(screen.queryByTestId("quick-chat-session-view")).toBeNull();
  });

  it("exposes Delete inside the persisted row menu rather than an unlabeled close icon", () => {
    renderModal();
    fireEvent.click(screen.getByTestId(HISTORY_TOGGLE_TESTID));

    const rows = screen.getAllByTestId("quick-chat-history-row");
    expect(within(rows[0]).queryByTestId("quick-chat-discard-setup")).toBeNull();
    const deleteButtons = screen.getAllByTestId("quick-chat-row-delete");
    expect(deleteButtons.length).toBeGreaterThan(0);
    fireEvent.click(deleteButtons[0]);
    expect(defaultQuickChatModalState.handleCloseTab).toHaveBeenCalled();
  });

  it("renders a 44px phone sheet drag handle and opens the bottom history drawer on mobile", () => {
    responsiveMock.isMobile = true;
    responsiveMock.isFinePointer = false;
    renderModal();

    expect(screen.getByTestId("quick-chat-sheet-handle").className).toContain("min-h-11");
    expect(screen.getByTestId(HISTORY_TOGGLE_TESTID).className).toContain("max-md:size-11");
  });
});

describe("QuickChatModal setup draft ownership", () => {
  const setupSessionId = "quick-chat-setup:ws-1:chat";
  const draftId = "quick-chat-setup-draft:local:ws-1";

  function discardSetupRow() {
    fireEvent.click(screen.getByTestId(HISTORY_TOGGLE_TESTID));
    fireEvent.click(screen.getByTestId("quick-chat-discard-setup"));
  }

  it("preserves the setup draft when discarding a setup draft that is not active", () => {
    setChatDraftText(draftId, "Keep the background setup draft");
    useQuickChatModalMock.mockReturnValue({
      ...defaultQuickChatModalState,
      activeSessionId: "chat-1",
      activeSession: { sessionId: "chat-1", workspaceId: WORKSPACE_ID, kind: "chat" },
      activeSessionNeedsAgent: false,
      sessions: [
        ...defaultQuickChatModalState.sessions,
        { sessionId: setupSessionId, workspaceId: WORKSPACE_ID, kind: "chat" },
      ],
    });
    renderModal();

    discardSetupRow();

    expect(getChatDraftText(draftId)).toBe("Keep the background setup draft");
    expect(defaultQuickChatModalState.handleCloseTab).toHaveBeenCalledWith(setupSessionId);
  });

  it("discards the setup draft when explicitly discarding its active setup row", () => {
    setChatDraftText(draftId, "Discard this setup draft");
    useQuickChatModalMock.mockReturnValue({
      ...defaultQuickChatModalState,
      activeSessionId: setupSessionId,
      activeSession: { sessionId: setupSessionId, workspaceId: WORKSPACE_ID, kind: "chat" },
      activeSessionNeedsAgent: true,
      sessions: [
        ...defaultQuickChatModalState.sessions,
        { sessionId: setupSessionId, workspaceId: WORKSPACE_ID, kind: "chat" },
      ],
    });
    renderModal();

    discardSetupRow();

    expect(getChatDraftText(draftId)).toBe("");
    expect(defaultQuickChatModalState.handleCloseTab).toHaveBeenCalledWith(setupSessionId);
  });

  it("preserves the active setup draft when clicking New Chat", () => {
    setChatDraftText(draftId, "Keep my unsent prompt");
    useQuickChatModalMock.mockReturnValue({
      ...defaultQuickChatModalState,
      activeSessionId: setupSessionId,
      activeSession: { sessionId: setupSessionId, workspaceId: WORKSPACE_ID, kind: "chat" },
      activeSessionNeedsAgent: true,
      sessions: [
        ...defaultQuickChatModalState.sessions,
        { sessionId: setupSessionId, workspaceId: WORKSPACE_ID, kind: "chat" },
      ],
    });
    renderModal();

    fireEvent.click(screen.getByTestId("quick-chat-new-agent"));

    expect(getChatDraftText(draftId)).toBe("Keep my unsent prompt");
    expect(handleNewChat).not.toHaveBeenCalled();
  });
});

describe("QuickChatModal — Escape with a pending clarification", () => {
  function renderWithConversationTab() {
    // mockReturnValue (not -Once): QuickChatModal's own escape-guard state
    // lives in this component and re-renders it on every guard toggle, which
    // re-invokes useQuickChatModal() more than the one time a *Once value
    // would cover.
    useQuickChatModalMock.mockReturnValue({
      ...defaultQuickChatModalState,
      activeSessionNeedsAgent: false,
    });
    renderModal();
  }

  it("lets Escape close the panel when no clarification is guarding it", () => {
    renderWithConversationTab();

    const event = fireEscape();

    expect(wasEscapeClaimedByDialog(event)).toBe(false);
    expect(handleOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes on an Escape that the focused editor prevents while it bubbles", () => {
    renderWithConversationTab();
    const target = screen.getByTestId(TOGGLE_ESCAPE_GUARD_TESTID);
    target.addEventListener("keydown", (event) => event.preventDefault());

    fireEvent.keyDown(target, { key: "Escape" });

    expect(handleOpenChange).toHaveBeenCalledWith(false);
  });

  it("swallows the first Escape while a clarification is pending and expanded, keeping the panel open", () => {
    renderWithConversationTab();

    fireEvent.click(screen.getByTestId(TOGGLE_ESCAPE_GUARD_TESTID));
    const event = fireEscape();

    expect(event.defaultPrevented).toBe(true);
    expect(wasEscapeClaimedByDialog(event)).toBe(true);
    expect(handleOpenChange).not.toHaveBeenCalled();
    expect(screen.getByTestId("quick-chat-panel")).toBeTruthy();
  });

  it("lets the second Escape close the panel once the clarification has collapsed", () => {
    renderWithConversationTab();

    fireEvent.click(screen.getByTestId(TOGGLE_ESCAPE_GUARD_TESTID)); // guard on: pending + expanded
    fireEscape(); // 1st Escape: collapses, swallowed
    fireEvent.click(screen.getByTestId(TOGGLE_ESCAPE_GUARD_TESTID)); // simulates the resulting collapse
    fireEscape(); // 2nd Escape: unguarded, closes

    expect(handleOpenChange).toHaveBeenCalledTimes(1);
    expect(handleOpenChange).toHaveBeenCalledWith(false);
  });
});
