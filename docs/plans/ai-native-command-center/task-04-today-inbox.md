---
id: task-04-today-inbox
title: Today Inbox, goal-to-task, board as secondary view
status: done
wave: 3
depends_on:
  - task-01-assistant-parity-and-change-journal
  - task-02-irreversible-holds-and-live-apply
  - task-03-visual-world-and-shell
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-005
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-001.8
  - AC-TASKS-COMMAND-CENTER-002.1
  - AC-TASKS-COMMAND-CENTER-002.2
  - AC-TASKS-COMMAND-CENTER-002.3
  - AC-TASKS-COMMAND-CENTER-002.4
  - AC-TASKS-COMMAND-CENTER-002.5
  - AC-TASKS-COMMAND-CENTER-002.6
  - AC-TASKS-COMMAND-CENTER-002.7
  - AC-TASKS-COMMAND-CENTER-002.8
  - AC-TASKS-COMMAND-CENTER-002.9
  - AC-TASKS-COMMAND-CENTER-005.5
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Work Order 04: Today Inbox, goal-to-task, board as secondary view

## Summary

`/` becomes the Today Inbox. Typing a goal creates a task with resolved
defaults. The kanban board moves to `/board`.

## Scope

- Today Inbox route: `Needs you` merge selector (needs-you inbox,
  clarifications, PR attention, failed inbox, holds), `Done` (24h, `Show
  earlier`), `Running`; inline resolve per kind; change history view (AC-001.8)
  reached from the Inbox, listing receipts and confirmed holds newest first
  with a link to each producing conversation, backed by
  `GET /workspaces/:id/changes`.
- Empty-workspace starter prompts.
- `create_task_from_goal` Core tool with `ambiguous` result; task card with
  a changeable workflow chip (journaled) and read-only repository and agent
  chips for the started task.
- Kanban view moved to `/board` with live updates; assistant can open it.
- Phone composition per UI-02M; `mobile-today-inbox.spec.ts`.

## ASCII UI preview

See [plan.md UI-01, UI-01E, UI-02, UI-02M](plan.md#ui-01-today-inbox-desktop--2-items-need-the-user-assistant-panel-closed).

```text
| NEEDS YOU  2                                            |
| ! Login flow    Support Apple sign-in too?  [Yes] [No]  |
| ! Billing CSV   PR #412 ready, checks pass  [Merge...]  |
| DONE TODAY  3 ...      RUNNING  4 ...                   |
| [ Tell the AI what to build or change...          (^) ] |
```

## Exclusions

- Task Thread (05). Overlays (06).

## Implementation acceptance conditions

1. Answering a choice question from the inbox removes the row and resumes the
   task without navigation.
2. "Add a health-check endpoint" in a one-repository workspace creates a task
   and shows its card; in a two-repository workspace the assistant asks which.
3. Phone: one scroll owner, no horizontal overflow, 44px targets.

## Verification commands

```bash
make -C apps/backend test
cd apps && pnpm --filter @kandev/web test -- today-inbox
cd apps && pnpm --filter @kandev/web e2e -- today-inbox.spec.ts mobile-today-inbox.spec.ts assistant-parity.spec.ts
```

## Likely files and dependencies

- `apps/web/src/kanban-route.tsx`, `apps/web/src/spa-routes.tsx`
- `apps/web/components/needs-you-inbox/`
- `apps/backend/internal/mcp/handlers/` (new Core tool)

## Results

Slice 1 (behind `features.todayInbox`, `KANDEV_FEATURES_TODAY_INBOX`, off in
every profile and restart-required):

- `/` renders the Today Inbox; `/board` and root links that select a board item
  (`workflowId`, `taskId`, `sessionId`, `graphFocus`) render the board. The
  rail's Home row reads Today and a Board row follows it.
- `Needs you` reuses the clarification rows, failed-task rows, and the PR
  attention section. It does not yet merge them into one oldest-first list or
  include held Confirmation Cards (WO02).
- `Done` (24h, `Show earlier`) and `Running` come from the workspace task list
  sorted by `updated_desc`, refetched on each task event. The row summary is the
  first sentence of the task description, not a generated outcome.
- Empty workspaces show three starter prompts named after the first repository;
  picking one fills the composer.
- The composer seeds a new assistant conversation and opens the panel. The
  user still picks the agent and sends; `create_task_from_goal` is not built.

Slice 2 (same flag):

- `create_task_from_goal_kandev` is a Core tool granted through the
  `goal-task` MCP capability to ephemeral assistant conversations only
  (kanban-task and configuration surfaces) while `features.todayInbox` is on.
  The backend action `mcp.create_task_from_goal` is registered only when the
  flag is on.
- The workspace comes from the authenticated calling assistant task, not the
  payload. Repository: the explicit `repository_id`, else the one most recently
  used in the workspace (20 latest non-ephemeral tasks), else the only one;
  several with no history return `ambiguous` with candidates and create
  nothing. Workflow: most recently used visible one, else first in sort order.
  Agent: the workspace default, else the existing create policy. Creation then
  runs through the unchanged `mcp.create_task` admission path.
- The chat renders the created task as a card with a link and repository,
  workflow, and agent chips; ambiguous and missing-setup results render as one
  summary line.

Slice 3: `Needs you` is one list, oldest first, merging clarifications, open
assistant holds (Confirmation Cards), failed tasks, and pull requests needing
attention (by their earliest observed reason); items without a known time go
last. Resolving a hold or answering a question removes its row in place. A
workspace with no tasks but open holds shows `Needs you` instead of the
starter prompts.

Slice 4: the change history at `/today/changes` (same flag), linked from the
Today Inbox header, merges journaled changes and confirmed irreversible
actions newest first (a confirmed action counts from when it ran). Each row
names who made the change, marks undone changes, and opens the producing
assistant conversation.

Slice 5: `Done` rows show a one-sentence outcome: the first sentence of the
newest agent text reply in the task's primary session (markdown stripped,
160 characters at most), read from the 20 latest messages of at most 20
visible tasks and cached per session revision. Tasks have no stored summary
field, so a task without an agent reply keeps the first sentence of its
description rather than its stage name.

Slice 6: the assistant is named Assistant (zh: 助手, zh-TW/HK: 助理, ja:
アシスタント, ko: 어시스턴트, pt-PT: Assistente) in every locale: the panel's
accessible name, the rail entry, the command palette, the shortcut, and copy
that called a conversation a quick chat. Search keywords keep the old name so
existing habits still find it. The rename is copy only and is not gated by
the flag; E2E locators moved to the new name.

Slice 7: the goal task card's workflow chip opens the change-workflow dialog;
the move is journaled as `task.workflow` with an undo that restores workflow,
step, and agent choices, and its receipt appears in the conversation through
`origin_session_id`. Repository and agent chips stay read-only because the
agent starts on creation (user decision, 2026-12-11). Verified against a
running backend: move journaled, undo restored the step, second undo `409`.

Chromium verified the starter prompt handoff, draft retention across Board
navigation, Today task outcomes, history, inline confirmation and resuming
a blocked task after an answer. Mobile Chrome verified row and send-button
targets, history navigation and horizontal bounds. MCP integration tests
verified single-repository creation and the ambiguous two-repository case.

Change history now offers Undo for reversible changes and uses the source
session to reopen a task or an Assistant chat. Chromium verified navigation
from a workflow receipt to the exact task session. The history view loads earlier changes and
confirmed actions from the same server cursor. The HTTP test covers ties,
actions confirmed long after creation, concurrent insertions and invalid
cursors. Goal task cards stay visible between groups of tool calls.

Chromium verified goal submission from Today through the mock assistant,
a repository lookup followed by a visible task card and Board navigation,
and a stage addition followed by Undo with Board open. The history test
retried an interrupted second page and undid an older stage addition.

### Goal creation and launch review

Both advertised assistant surfaces check the caller's ephemeral task,
session, workspace and write permission before returning candidates or
defaults. Repeat admission when creating the task. A disconnected
explicit choice returns the available alternatives even when recent use
or a single repository would resolve an unspecified goal. For a sole
alternative the tool instructs the assistant to offer cancellation.

Desktop and mobile Chromium sent a stale selection followed by a valid
goal. The workspace contained one matching task with one session using
the default profile. The mock agent replied to the goal and the Board
showed the same task without reloading. Both projects also exercised
workflow stage creation and Undo. Desktop verified the live board column
and both checked the final workflow via the API. The 118 focused MCP
tests included ordinary creation rollback and external-ID retry behavior.
