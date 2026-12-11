"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "@/lib/routing/client-router";
import { useCommands, useCommandPanelOpen } from "@/lib/commands/command-registry";
import type { CommandPanelMode, CommandItem as CommandItemType } from "@/lib/commands/types";
import { selectCommandSearchResult } from "@/lib/commands/search";
import { useCommandChildren } from "@/hooks/use-command-children";
import { useCommandPanelShortcuts } from "@/hooks/use-command-panel-shortcuts";
import { useAppStore } from "@/components/state-provider";
import {
  isCommandPanelScopeMode,
  type CommandPanelScopeMode,
} from "@/components/command-panel-scope-switcher";

import type {
  ConversationSearchState,
  ConversationTask as Task,
} from "@/lib/types/conversation-search";
import { useCommandPanelTaskNavigation } from "@/hooks/use-command-panel-task-navigation";
import { useInlineTaskSearchEffect } from "@/hooks/use-command-panel-task-results";
import {
  CommandPanelView,
  MODE_COMMANDS,
  MODE_COMMAND_CHILDREN,
  MODE_SEARCH_TASKS,
  getTaskResultValue,
} from "@/components/command-panel-footer";

function handleImmediateCommand(
  event: React.KeyboardEvent,
  commands: CommandItemType[],
  selectedValue: string,
  close: () => void,
) {
  if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return false;
  event.preventDefault();
  event.stopPropagation();
  if (
    event.repeat ||
    event.nativeEvent.isComposing ||
    event.keyCode === 229 ||
    event.altKey ||
    event.shiftKey
  )
    return true;
  const command = commands.find((item) => item.id === selectedValue);
  if (command?.immediateAction && !command.disabled) {
    close();
    command.immediateAction();
  }
  return true;
}

function useCommandPanelState(mode: CommandPanelMode, setMode: (mode: CommandPanelMode) => void) {
  const [search, setSearch] = useState("");
  const [inputCommand, setInputCommand] = useState<CommandItemType | null>(null);
  const [taskResults, setTaskResults] = useState<Task[]>([]);
  const [conversationState, setConversationState] = useState<ConversationSearchState>("ready");
  const [isSearching, setIsSearching] = useState(false);
  const [selectedValue, setSelectedValue] = useState("");
  return {
    mode,
    setMode,
    search,
    setSearch,
    inputCommand,
    setInputCommand,
    taskResults,
    setTaskResults,
    conversationState,
    setConversationState,
    isSearching,
    setIsSearching,
    selectedValue,
    setSelectedValue,
  };
}

type CommandPanelEffectsOptions = {
  open: boolean;
  state: ReturnType<typeof useCommandPanelState>;
  workspaceId: string | null;
  workflowId: string | null;
  steps: { id: string; position: number; show_in_command_panel?: boolean }[];
  modeRequestVersion: number;
};

function useCommandPanelEffects(options: CommandPanelEffectsOptions) {
  const { open, state, workspaceId, workflowId, steps, modeRequestVersion } = options;
  const {
    mode,
    search,
    setMode,
    setSearch,
    setInputCommand,
    setTaskResults,
    setIsSearching,
    setSelectedValue,
  } = state;
  const previousRequestVersion = useRef(modeRequestVersion);
  useEffect(() => {
    if (previousRequestVersion.current === modeRequestVersion) return;
    previousRequestVersion.current = modeRequestVersion;
    setSearch("");
    setInputCommand(null);
    setTaskResults([]);
    setSelectedValue("");
  }, [modeRequestVersion, setInputCommand, setSearch, setSelectedValue, setTaskResults]);
  useEffect(() => {
    if (!open) {
      const t = setTimeout(() => {
        setMode(MODE_COMMANDS);
        setSearch("");
        setInputCommand(null);
        setTaskResults([]);
        setSelectedValue("");
      }, 200);
      return () => clearTimeout(t);
    }
  }, [open, setMode, setSearch, setInputCommand, setTaskResults, setSelectedValue]);

  useInlineTaskSearchEffect({
    setConversationState: state.setConversationState,
    mode,
    search,
    open,
    workspaceId,
    workflowId,
    steps,
    setTaskResults,
    setIsSearching,
  });
}

function useFirstResultSelection(
  open: boolean,
  state: ReturnType<typeof useCommandPanelState>,
  commands: CommandItemType[],
) {
  const { mode, search, taskResults, setSelectedValue } = state;

  // Every branch is a functional update, so a re-registration of the command
  // list or a late batch of results never discards a selection the user moved.
  useEffect(() => {
    if (!open) return;

    if (mode === MODE_COMMANDS || mode === MODE_COMMAND_CHILDREN) {
      // Matching commands render above the task preview once there is a query,
      // so the default highlight has to follow that order: Enter on "archive"
      // must run the Archive command, not the first task the query fuzzy-matched.
      // Task results arrive 300ms behind the keystroke, so this stays a
      // functional update: a row the user arrow-keyed to in the meantime must
      // survive the results landing rather than snap back to the default.
      const commandsLeadResults = mode === MODE_COMMAND_CHILDREN || Boolean(search.trim());
      const taskResultValues =
        mode === MODE_COMMAND_CHILDREN ? [] : taskResults.map(getTaskResultValue);
      setSelectedValue((current) =>
        selectCommandSearchResult({
          commands,
          search,
          taskResultValues,
          preferredValue: current,
          commandsLeadResults,
        }),
      );
      return;
    }

    if (mode === MODE_SEARCH_TASKS) {
      const taskResultValues = taskResults.map(getTaskResultValue);
      setSelectedValue((current) =>
        current && taskResultValues.includes(current) ? current : (taskResultValues[0] ?? ""),
      );
      return;
    }

    setSelectedValue("");
  }, [commands, mode, open, search, setSelectedValue, taskResults]);
}

type CommandPanelHandlerOptions = {
  state: ReturnType<typeof useCommandPanelState>;
  setOpen: (open: boolean) => void;
  commands: CommandItemType[];
  kanbanSteps: { id: string; title: string; color: string }[];
  repositories: Array<{ id: string; local_path: string }>;
  onTaskSelect: (task: Task) => void;
};

function useCommandPanelHandlers({
  state,
  setOpen,
  commands,
  kanbanSteps,
  repositories,
  onTaskSelect,
}: CommandPanelHandlerOptions) {
  const { mode, search, inputCommand, setMode, setSearch, setInputCommand } = state;

  const grouped = useMemo(() => {
    const map = new Map<string, CommandItemType[]>();
    for (const cmd of commands) {
      const existing = map.get(cmd.group) ?? [];
      existing.push(cmd);
      map.set(cmd.group, existing);
    }
    return Array.from(map.entries()).sort(
      ([, a], [, b]) =>
        Math.min(...a.map((c) => c.priority ?? 100)) - Math.min(...b.map((c) => c.priority ?? 100)),
    );
  }, [commands]);

  const stepMap = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const step of kanbanSteps) map.set(step.id, { name: step.title, color: step.color });
    return map;
  }, [kanbanSteps]);

  const repoMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const repo of repositories) map.set(repo.id, repo.local_path);
    return map;
  }, [repositories]);

  const handleSelect = useCallback(
    (cmd: CommandItemType) => {
      if (cmd.disabled) return;
      if (cmd.enterMode) {
        if (cmd.enterMode === "input") setInputCommand(cmd);
        setMode(cmd.enterMode);
        setSearch("");
        return;
      }
      if (cmd.action) {
        if (!cmd.keepOpen) setOpen(false);
        cmd.action();
      }
    },
    [setOpen, setMode, setSearch, setInputCommand],
  );

  const handleTaskSelect = useCallback(
    (task: Task) => {
      setOpen(false);
      onTaskSelect(task);
    },
    [onTaskSelect, setOpen],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (mode === "input" && e.key === "Enter" && search.trim() && inputCommand?.onInputSubmit) {
        e.preventDefault();
        setOpen(false);
        inputCommand.onInputSubmit(search.trim());
        return;
      }
      if (!isCommandPanelScopeMode(mode) && e.key === "Backspace" && !search) {
        e.preventDefault();
        setMode(MODE_COMMANDS);
        setSearch("");
        setInputCommand(null);
      }
    },
    [mode, search, inputCommand, setOpen, setMode, setSearch, setInputCommand],
  );

  const onScopeChange = (nextMode: CommandPanelScopeMode) => {
    setMode(nextMode);
    setInputCommand(null);
  };

  const goBack = useCallback(() => {
    setMode(MODE_COMMANDS);
    setSearch("");
    setInputCommand(null);
  }, [setMode, setSearch, setInputCommand]);

  return {
    grouped,
    stepMap,
    repoMap,
    handleSelect,
    handleTaskSelect,
    handleKeyDown,
    onScopeChange,
    goBack,
  };
}

function findLastWorkflowStepId(steps: { id: string; position: number }[]) {
  let lastStep: { id: string; position: number } | undefined;
  for (const step of steps) {
    if (!lastStep || step.position > lastStep.position) lastStep = step;
  }
  return lastStep?.id;
}

function useCommandPanelLiveTasks() {
  const kanbanTasks = useAppStore((state) => state.kanban.tasks);
  const kanbanWorkflowId = useAppStore((state) => state.kanban.workflowId);
  const kanbanSteps = useAppStore((state) => state.kanban.steps);
  const kanbanSnapshots = useAppStore((state) => state.kanbanMulti?.snapshots ?? {});
  return useMemo(() => {
    const tasks = new Map<string, (typeof kanbanTasks)[number]>();
    const lastStepIdByWorkflowId = new Map<string, string>();
    for (const snapshot of Object.values(kanbanSnapshots)) {
      for (const task of snapshot.tasks) tasks.set(task.id, task);
    }
    for (const [workflowId, snapshot] of Object.entries(kanbanSnapshots)) {
      const lastStepId = findLastWorkflowStepId(snapshot.steps);
      if (lastStepId) lastStepIdByWorkflowId.set(workflowId, lastStepId);
    }
    for (const task of kanbanTasks) tasks.set(task.id, task);
    const activeLastStepId = findLastWorkflowStepId(kanbanSteps);
    if (kanbanWorkflowId && activeLastStepId) {
      lastStepIdByWorkflowId.set(kanbanWorkflowId, activeLastStepId);
    }
    return { tasks, lastStepIdByWorkflowId, steps: kanbanSteps, workflowId: kanbanWorkflowId };
  }, [kanbanSnapshots, kanbanSteps, kanbanTasks, kanbanWorkflowId]);
}

function useCommandPanelRepositories(workspaceId: string | null) {
  const repositories = useAppStore((state) => state.repositories.itemsByWorkspaceId);
  return workspaceId ? (repositories[workspaceId] ?? []) : [];
}

// eslint-disable-next-line max-lines-per-function -- composition root keeps hook ordering and view wiring together.
export function CommandPanel() {
  const { open, setOpen, mode: panelMode, setMode, modeRequestVersion } = useCommandPanelOpen();
  const registeredCommands = useCommands();
  const pathname = usePathname();
  const {
    tasks: liveTasksById,
    lastStepIdByWorkflowId,
    steps: kanbanSteps,
    workflowId: kanbanWorkflowId,
  } = useCommandPanelLiveTasks();
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  const activeTaskId = useAppStore((state) => state.tasks.activeTaskId);
  const repositories = useCommandPanelRepositories(workspaceId);
  const handleTaskNavigation = useCommandPanelTaskNavigation(pathname, activeTaskId);
  const state = useCommandPanelState(panelMode, setMode);
  const {
    mode,
    search,
    inputCommand,
    taskResults,
    isSearching,
    selectedValue,
    setSelectedValue,
    setSearch,
  } = state;
  const children = useCommandChildren({
    commands: registeredCommands,
    open,
    contextKey: `${workspaceId}:${activeTaskId}`,
    mode,
    setMode,
    search,
    setSearch,
    selection: selectedValue,
    setSelection: setSelectedValue,
  });
  const commands = children.commands;
  useCommandPanelEffects({
    open,
    state,
    workspaceId,
    workflowId: kanbanWorkflowId,
    steps: kanbanSteps,
    modeRequestVersion,
  });
  useFirstResultSelection(open, state, commands);
  useCommandPanelShortcuts({
    open,
    setOpen,
    mode,
    setMode,
    setSearch,
  });
  const handlers = useCommandPanelHandlers({
    state,
    setOpen,
    commands,
    kanbanSteps,
    repositories,
    onTaskSelect: handleTaskNavigation,
  });

  return (
    <CommandPanelView
      open={open}
      setOpen={setOpen}
      mode={mode}
      inputCommand={children.parent ?? inputCommand}
      selectedValue={selectedValue}
      setSelectedValue={setSelectedValue}
      search={search}
      setSearch={setSearch}
      handleKeyDown={(event) => {
        if (handleImmediateCommand(event, commands, selectedValue, () => setOpen(false))) return;
        if (
          mode === MODE_COMMAND_CHILDREN &&
          (event.key === "Escape" || (event.key === "Backspace" && !search))
        ) {
          event.preventDefault();
          event.stopPropagation();
          children.back();
          return;
        }
        handlers.handleKeyDown(event);
      }}
      onEscapeKeyDown={
        mode === MODE_COMMAND_CHILDREN
          ? (event) => {
              event.preventDefault();
              children.back();
            }
          : undefined
      }
      onScopeChange={handlers.onScopeChange}
      goBack={mode === MODE_COMMAND_CHILDREN ? children.back : handlers.goBack}
      commands={commands}
      grouped={handlers.grouped}
      handleSelect={(command) => {
        if (command.disabled) return;
        if (command.children) {
          children.enter(command);
          return;
        }
        handlers.handleSelect(command);
      }}
      isSearching={mode === MODE_COMMAND_CHILDREN ? false : isSearching}
      conversationState={state.conversationState}
      taskResults={mode === MODE_COMMAND_CHILDREN ? [] : taskResults}
      stepMap={handlers.stepMap}
      repoMap={handlers.repoMap}
      liveTasksById={liveTasksById}
      lastStepIdByWorkflowId={lastStepIdByWorkflowId}
      handleTaskSelect={handlers.handleTaskSelect}
    />
  );
}
