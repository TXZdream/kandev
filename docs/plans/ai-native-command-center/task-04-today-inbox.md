---
id: task-04-today-inbox
title: Today Inbox, goal-to-task, board as secondary view
status: pending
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
  changeable choice chips (journaled).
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

Not started.
