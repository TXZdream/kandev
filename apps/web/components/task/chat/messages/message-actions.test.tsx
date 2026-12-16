import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { StoreApi } from "zustand";
import { StateProvider, useAppStoreApi } from "@/components/state-provider";
import { defaultState } from "@/lib/state/default-state";
import {
  sessionId as toSessionId,
  taskId as toTaskId,
  type Message,
  type Turn,
} from "@/lib/types/http";
import type { AppState } from "@/lib/state/store";
import { resolveMessageTimeLocale } from "@/lib/i18n/message-time";
import { MessageActions } from "./message-actions";

const TOUCH_DRAWER = vi.hoisted(() => ({ enabled: false }));
const { copyToClipboard } = vi.hoisted(() => ({
  copyToClipboard: vi.fn().mockResolvedValue(true),
}));
const FORK = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("@/lib/services/session-launch-service", () => ({
  forkConversation: FORK.request,
}));

vi.mock("@/hooks/use-compact-task-chrome", () => ({
  useTouchDrawer: () => TOUCH_DRAWER.enabled,
}));

vi.mock("@/lib/utils/copy-to-clipboard", () => ({ copyToClipboard }));

const MESSAGE_TIMESTAMP = "2026-07-20T10:15:00Z";
const MESSAGE_MORE_META_TEST_ID = "message-more-meta";
const TURN_COMPLETED_AT = "2026-07-20T10:15:05Z";

function assistantMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: "msg-1",
    session_id: toSessionId("sess-1"),
    task_id: toTaskId("task-1"),
    author_type: "agent",
    content: "hello",
    type: "message",
    created_at: MESSAGE_TIMESTAMP,
    ...overrides,
  };
}

function userMessage(overrides: Partial<Message> = {}): Message {
  return {
    ...assistantMessage(),
    author_type: "user",
    turn_id: "turn-1",
    ...overrides,
  };
}

function turn(overrides: Partial<Turn> = {}): Turn {
  return {
    id: "turn-1",
    session_id: toSessionId("sess-1"),
    task_id: toTaskId("task-1"),
    created_at: MESSAGE_TIMESTAMP,
    started_at: MESSAGE_TIMESTAMP,
    updated_at: MESSAGE_TIMESTAMP,
    ...overrides,
  };
}

let storeApi: StoreApi<AppState> | null = null;

function StoreCapture() {
  storeApi = useAppStoreApi();
  return null;
}

function renderMessageActions(message: Message, messageTurn?: Turn, nativeCodexEnabled = false) {
  render(
    <StateProvider>
      <StoreCapture />
      <MessageActions message={message} />
    </StateProvider>,
  );

  if (!messageTurn) return;

  const capturedStore = storeApi;
  if (!capturedStore) throw new Error("App store was not captured");
  if (nativeCodexEnabled) {
    act(() => {
      capturedStore
        .getState()
        .setFeatures({ ...capturedStore.getState().features, codexAppServer: true });
    });
  }
  act(() => {
    capturedStore.getState().addTurn(messageTurn);
  });
}

afterEach(() => {
  TOUCH_DRAWER.enabled = false;
  cleanup();
  storeApi = null;
  copyToClipboard.mockClear();
  FORK.request.mockReset();
});

describe("MessageActions copy", () => {
  it("copies the full stored text, prefix included, for a coordinator About-prefixed message", () => {
    const content = "About KAN-418: why is this here?";
    render(
      <StateProvider>
        <MessageActions message={userMessage({ content })} />
      </StateProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /copy message to clipboard/i }));

    expect(copyToClipboard).toHaveBeenCalledWith(content);
  });
});

describe("MessageActions timestamp tooltip", () => {
  it("renders the relative timestamp as a <time> element with the absolute short form as its title", () => {
    const { container } = render(
      <StateProvider>
        <MessageActions message={assistantMessage()} />
      </StateProvider>,
    );

    const timeEl = container.querySelector("time");
    expect(timeEl).not.toBeNull();
    expect(timeEl?.getAttribute("dateTime")).toBe(MESSAGE_TIMESTAMP);
    expect(timeEl?.getAttribute("title")).toBe(
      new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(
        new Date(MESSAGE_TIMESTAMP),
      ),
    );
  });

  it.each([
    ["absolute_short", { dateStyle: "short", timeStyle: "short" }],
    ["absolute_long", { dateStyle: "long", timeStyle: "medium" }],
  ] as const)("renders the %s label and relative counterpart", (display, options) => {
    const { container } = render(
      <StateProvider
        initialState={{
          userSettings: { ...defaultState.userSettings, messageTimeDisplay: display },
        }}
      >
        <MessageActions message={assistantMessage()} />
      </StateProvider>,
    );

    const timeEl = container.querySelector("time");
    const label = new Intl.DateTimeFormat(resolveMessageTimeLocale(), options).format(
      new Date(MESSAGE_TIMESTAMP),
    );
    expect(timeEl?.textContent).toBe(label);
    expect(timeEl?.getAttribute("title")).toMatch(/ago$/);
    expect(timeEl?.getAttribute("aria-label")).toContain(label);
    expect(timeEl?.getAttribute("aria-label")).toContain(timeEl?.getAttribute("title") ?? "");
  });

  it("exposes both the visible timestamp and counterpart in its accessible name", () => {
    const { container } = render(
      <StateProvider>
        <MessageActions message={assistantMessage()} />
      </StateProvider>,
    );

    const timeEl = container.querySelector("time");
    const label = timeEl?.textContent ?? "";
    const counterpart = timeEl?.getAttribute("title") ?? "";
    const accessibleName = timeEl?.getAttribute("aria-label") ?? "";
    expect(accessibleName).toContain(label);
    expect(accessibleName).toContain(counterpart);
  });

  it.each(["", "not-a-date", "0", "2026-02-30T10:00:00Z"])(
    "omits the timestamp affordance for invalid created_at value %j",
    (createdAt) => {
      const { container } = render(
        <StateProvider>
          <MessageActions message={assistantMessage({ created_at: createdAt })} />
        </StateProvider>,
      );

      expect(container.querySelector("time")).toBeNull();
      expect(container.textContent).not.toContain("Invalid Date");
      expect(screen.getByRole("button", { name: /copy message to clipboard/i })).toBeTruthy();
    },
  );

  it("omits the timestamp element entirely when showTimestamp is false", () => {
    const { container } = render(
      <StateProvider>
        <MessageActions message={assistantMessage()} showTimestamp={false} />
      </StateProvider>,
    );

    expect(container.querySelector("time")).toBeNull();
  });
});

describe("MessageActions timestamp tooltip on touch devices", () => {
  it("exposes the full absolute time via a tap-to-open drawer instead of relying on hover-only title", () => {
    TOUCH_DRAWER.enabled = true;
    const expectedAbsoluteTime = new Intl.DateTimeFormat(undefined, {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(MESSAGE_TIMESTAMP));

    render(
      <StateProvider>
        <MessageActions message={assistantMessage()} />
      </StateProvider>,
    );

    const trigger = screen.getByTestId("message-timestamp-trigger");
    expect(trigger.querySelector("time")).not.toBeNull();
    expect(screen.queryByText(expectedAbsoluteTime)).toBeNull();

    fireEvent.click(trigger);

    expect(screen.getByText(expectedAbsoluteTime)).not.toBeNull();
  });
});

function openMoreMenu() {
  const trigger = screen.getByTestId("message-more-actions");
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  return trigger;
}

describe("MessageActions action row disclosure", () => {
  it("keeps the action row visible for coarse pointers at tablet widths", () => {
    TOUCH_DRAWER.enabled = true;

    renderMessageActions(userMessage(), turn({ completed_at: TURN_COMPLETED_AT }));

    const actions = screen.getByTestId("message-more-actions").parentElement;
    expect(actions).not.toBeNull();
    expect(actions?.className).toContain("opacity-100");
    expect(actions?.className).not.toContain("md:opacity-0");
  });
});

describe("MessageActions favorite toggle", () => {
  it("renders Favorite inside the More menu and calls onToggleFavorite when selected", () => {
    const onToggleFavorite = vi.fn();
    render(
      <StateProvider>
        <MessageActions
          message={assistantMessage()}
          isFavorite={false}
          onToggleFavorite={onToggleFavorite}
        />
      </StateProvider>,
    );

    const more = openMoreMenu();
    expect(more.className).toContain("max-md:size-11");
    expect(more.className).toContain("pointer-coarse:size-11");
    fireEvent.click(screen.getByRole("menuitem", { name: /mark as favorite/i }));
    expect(onToggleFavorite).toHaveBeenCalledTimes(1);
  });

  it("shows 'Remove from favorites' inside More menu when isFavorite is true", () => {
    render(
      <StateProvider>
        <MessageActions
          message={assistantMessage()}
          isFavorite={true}
          onToggleFavorite={() => {}}
        />
      </StateProvider>,
    );

    openMoreMenu();
    expect(screen.getByRole("menuitem", { name: /remove from favorites/i })).toBeTruthy();
  });

  it("omits the favorite item when onToggleFavorite is not provided", () => {
    render(
      <StateProvider>
        <MessageActions message={assistantMessage()} />
      </StateProvider>,
    );

    expect(screen.queryByRole("button", { name: /favorite/i })).toBeNull();
  });
});

describe("MessageActions turn duration", () => {
  it("renders the completed user prompt duration inside the More menu", () => {
    renderMessageActions(userMessage(), turn({ completed_at: TURN_COMPLETED_AT }));

    openMoreMenu();
    const meta = screen.getByTestId(MESSAGE_MORE_META_TEST_ID);
    expect(meta.textContent).toContain("5s");
    const hourglass = meta.querySelector("svg");
    expect(hourglass?.getAttribute("aria-hidden")).toBe("true");
  });

  it("omits duration while the prompt turn is running", () => {
    renderMessageActions(userMessage(), turn());

    expect(screen.queryByTestId(MESSAGE_MORE_META_TEST_ID)).toBeNull();
  });

  it("renders a zero-second completed duration inside the More menu", () => {
    renderMessageActions(userMessage(), turn({ completed_at: "2026-07-20T10:14:59Z" }));

    openMoreMenu();
    expect(screen.getByTestId(MESSAGE_MORE_META_TEST_ID).textContent).toContain("0s");
  });

  it("omits duration for completed agent messages", () => {
    renderMessageActions(
      assistantMessage({ turn_id: "turn-1" }),
      turn({ completed_at: TURN_COMPLETED_AT }),
    );

    expect(screen.queryByTestId(MESSAGE_MORE_META_TEST_ID)).toBeNull();
  });

  it("renders multi-unit duration cleanly inside the More menu", () => {
    renderMessageActions(
      userMessage({ created_at: "2026-07-20T10:10:00Z" }),
      turn({ completed_at: "2026-07-20T10:15:23Z" }),
    );

    openMoreMenu();
    expect(screen.getByTestId(MESSAGE_MORE_META_TEST_ID).textContent).toContain("5m 23s");
  });
});

describe("MessageActions native conversation fork", () => {
  it.each([false, true])("confirms and selects the forked session on touch=%s", async (touch) => {
    TOUCH_DRAWER.enabled = touch;
    FORK.request.mockResolvedValueOnce({
      task_id: "task-1",
      session_id: "forked-session",
      state: "STARTING",
    });
    const message = assistantMessage({ turn_id: "turn-1" });
    renderMessageActions(
      message,
      turn({ completed_at: TURN_COMPLETED_AT, metadata: { agent_type: "codex-app-server" } }),
      true,
    );

    openMoreMenu();
    fireEvent.click(screen.getByTestId("fork-conversation-trigger"));
    expect(screen.getByText(/files remain shared/i)).toBeTruthy();
    fireEvent.click(screen.getByTestId("fork-conversation-confirm"));

    await waitFor(() =>
      expect(FORK.request).toHaveBeenCalledWith(
        expect.objectContaining({
          task_id: "task-1",
          session_id: "sess-1",
          turn_id: "turn-1",
          request_id: expect.any(String),
        }),
      ),
    );
    await waitFor(() => {
      expect(storeApi?.getState().tasks.activeSessionId).toBe("forked-session");
    });
  });

  it("does not offer a fork while the Kandev turn is active", () => {
    renderMessageActions(
      assistantMessage({ turn_id: "turn-1" }),
      turn({ metadata: { agent_type: "codex-app-server" } }),
      true,
    );

    expect(screen.queryByTestId("fork-conversation-trigger")).toBeNull();
  });
});
