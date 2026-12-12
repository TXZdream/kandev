import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { CommandRegistryProvider, useCommands } from "@/lib/commands/command-registry";
import type { CommandItem } from "@/lib/commands/types";

const mocks = vi.hoisted(() => {
  const state = {
    quickChat: {
      isOpen: true,
      activeSessionId: "quick-session",
    },
    tasks: { activeTaskId: "task-1", activeSessionId: "task-session" },
    kanban: { tasks: [{ id: "task-1", title: "Underlying task" }] },
    taskSessions: {
      items: {
        "quick-session": { cancellation_pending: false },
        "quick-session-b": { cancellation_pending: false },
        "task-session": { cancellation_pending: false },
      },
    },
    chatInput: { cancellingBySessionId: {} as Record<string, boolean> },
  };

  return {
    state,
    setCancelTurnPending: (sessionId: string, pending: boolean) => {
      if (pending) state.chatInput.cancellingBySessionId[sessionId] = true;
      else delete state.chatInput.cancellingBySessionId[sessionId];
    },
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/components/state-provider", () => ({
  useAppStore: (selector: (state: typeof mocks.state) => unknown) => selector(mocks.state),
  useAppStoreApi: () => ({
    getState: () => ({ ...mocks.state, setCancelTurnPending: mocks.setCancelTurnPending }),
  }),
}));

import { QuickChatCancelCommands } from "./quick-chat-cancel-commands";

function CommandsProbe({ onCommands }: { onCommands: (commands: CommandItem[]) => void }) {
  const commands = useCommands();

  useEffect(() => onCommands(commands), [commands, onCommands]);

  return null;
}

function cancelCommand(commands: CommandItem[]) {
  return commands.find((command) => command.id === "session-cancel");
}

function cancellationCommands(commands: CommandItem[]) {
  return commands.filter((command) => command.id === "session-cancel");
}

async function expectCancellationCount(onCommands: ReturnType<typeof vi.fn>, count: number) {
  await waitFor(() =>
    expect(cancellationCommands(onCommands.mock.lastCall?.[0] ?? [])).toHaveLength(count),
  );
  return cancellationCommands(onCommands.mock.lastCall?.[0] ?? []);
}

// eslint-disable-next-line max-lines-per-function -- registry lifecycle cases share one focused harness.
describe("QuickChatCancelCommands", () => {
  beforeEach(() => {
    mocks.state.quickChat.isOpen = true;
    mocks.state.quickChat.activeSessionId = "quick-session";
    mocks.state.taskSessions.items["quick-session"].cancellation_pending = false;
    mocks.state.taskSessions.items["quick-session-b"].cancellation_pending = false;
    mocks.state.taskSessions.items["task-session"].cancellation_pending = false;
    mocks.state.chatInput.cancellingBySessionId = {};
  });

  afterEach(() => cleanup());

  it("registers cancellation only while its conversation is the active Quick Chat tab", async () => {
    const onCancel = vi.fn(async () => {});
    const onCommands = vi.fn();
    const { rerender } = render(
      <CommandRegistryProvider>
        <QuickChatCancelCommands sessionId="quick-session" isWorking onCancel={onCancel} />
        <CommandsProbe onCommands={onCommands} />
      </CommandRegistryProvider>,
    );

    await waitFor(() => expect(cancelCommand(onCommands.mock.lastCall?.[0] ?? [])).toBeDefined());
    await cancelCommand(onCommands.mock.lastCall?.[0] ?? [])?.action?.();
    expect(onCancel).toHaveBeenCalledOnce();

    mocks.state.quickChat.activeSessionId = "quick-session-b";
    rerender(
      <CommandRegistryProvider>
        <QuickChatCancelCommands sessionId="quick-session" isWorking onCancel={onCancel} />
        <CommandsProbe onCommands={onCommands} />
      </CommandRegistryProvider>,
    );
    await waitFor(() => expect(cancelCommand(onCommands.mock.lastCall?.[0] ?? [])).toBeUndefined());
  });

  it("ignores a second cancellation while the first request is pending", async () => {
    let resolveCancel: (() => void) | undefined;
    const onCancel = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveCancel = resolve;
        }),
    );
    const onCommands = vi.fn();
    render(
      <CommandRegistryProvider>
        <QuickChatCancelCommands sessionId="quick-session" isWorking onCancel={onCancel} />
        <CommandsProbe onCommands={onCommands} />
      </CommandRegistryProvider>,
    );

    await waitFor(() => expect(cancelCommand(onCommands.mock.lastCall?.[0] ?? [])).toBeDefined());
    const command = cancelCommand(onCommands.mock.lastCall?.[0] ?? []);
    if (!command?.action) throw new Error("Missing Quick Chat cancellation command");

    const firstRequest = command.action();
    await waitFor(() => expect(onCancel).toHaveBeenCalledOnce());
    await command.action();
    expect(onCancel).toHaveBeenCalledOnce();

    resolveCancel?.();
    await firstRequest;
  });

  it("skips backend-pending cancellation and clears its failed request guard after failure", async () => {
    const onCancel = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("cancel failed"))
      .mockResolvedValueOnce(undefined);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const onCommands = vi.fn();
    try {
      render(
        <CommandRegistryProvider>
          <QuickChatCancelCommands sessionId="quick-session" isWorking onCancel={onCancel} />
          <CommandsProbe onCommands={onCommands} />
        </CommandRegistryProvider>,
      );

      const commands = await expectCancellationCount(onCommands, 1);
      mocks.state.taskSessions.items["quick-session"].cancellation_pending = true;
      await commands[0].action?.();
      expect(onCancel).not.toHaveBeenCalled();

      mocks.state.taskSessions.items["quick-session"].cancellation_pending = false;
      await commands[0].action?.();
      expect(consoleError).toHaveBeenCalledWith(
        "Failed to cancel Quick Chat turn:",
        expect.any(Error),
      );
      await commands[0].action?.();
      expect(onCancel).toHaveBeenCalledTimes(2);
    } finally {
      consoleError.mockRestore();
    }
  });
});
