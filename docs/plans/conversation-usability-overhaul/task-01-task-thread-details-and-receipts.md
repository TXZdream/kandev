---
id: task-01-task-thread-details-and-receipts
title: Separate Task Thread Details, unify top-pinned decisions, and collapse receipts
status: pending
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-003
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-001.3
  - AC-TASKS-COMMAND-CENTER-001.4
  - AC-TASKS-COMMAND-CENTER-001.5
  - AC-TASKS-COMMAND-CENTER-001.6
  - AC-TASKS-COMMAND-CENTER-001.9
  - AC-TASKS-COMMAND-CENTER-003.1
  - AC-TASKS-COMMAND-CENTER-003.2
  - AC-TASKS-COMMAND-CENTER-003.8
  - AC-TASKS-COMMAND-CENTER-004.9
---

# Separate Task Thread Details, unify top-pinned decisions, and collapse receipts

## Summary

Reclaim the upper half of Task Thread and Assistant conversations: replace the
stacked two-row Task Thread header with a single compact bar and an in-place
`Conversation | Details` switch, remove the duplicate composer session picker,
pin irreversible confirmations consistently at the top of both conversation
surfaces with a 2px ink outline and equal-weight Cancel, and fold
`ChangeReceipts` behind a single initially closed disclosure.

## In scope

- Convert `TaskThreadHeader` into a single-row compact bar (`Back`, editable
  title with compact outcome indicator, `Conversation | Details` segmented
  control on desktop / toggle on phone, single `MobileSessionsPicker`, and
  overflow/panels menus).
- Move outcome summary, task description, `WorkflowStepper` + `EditStagesButton`,
  code-host branch/unavailable note, PR/MR status, dependencies, autopilot,
  task graph, share, and usage summary into the in-place `Details` view while
  keeping `TaskThreadBody` mounted (hidden without unmounting) so scroll,
  streaming, draft, and attachments survive toggles.
- Pass `hideSessionsDropdown` from `TaskThreadBody` to `TaskChatPanel` so the
  session switcher renders once.
- Pin `ConversationHolds` at the top of `QuickChatContent` (matching
  `TaskThread`) inside a shared `max-h-[25dvh]` bounded container.
- Standardize `ConfirmationCard` everywhere to `border-2 border-ink-rule`,
  change `Cancel` from `variant="ghost"` to `variant="outline"` with equal
  access, add a status icon paired with label, and fix dark-mode destructive
  button contrast (remove `dark:text-red-300` collision).
- Collapse `ChangeReceipts` into one session-scoped initially closed disclosure
  (`Recent changes (N)`) across Task Thread and Assistant, replacing raw `∅`
  with localized `"None"` and keeping undo/conflict feedback readable.

## Out of scope

Dissolving `ChatStatusBar`, slimming `ChatInputToolbar`, cleaning
`MessageActions`, Today dashboard changes, or warm-paper chrome re-theming
(handled in Tasks 02 to 04).

## Acceptance

1. Opening a Task Thread shows `Conversation` with a single-row header and one
   session switcher; toggling `Details` reveals outcome, description, stages,
   and code-host/PR/MR links without losing transcript scroll, active stream,
   draft text, or staged attachments.
2. Open `ConfirmationCard` holds pin at the top of both Task Thread and
   Assistant (capped at `25dvh`), display `border-2 border-ink-rule` and
   equal-weight `Cancel`/`Confirm` with AA contrast, and vanish immediately on
   resolution without reserving space.
3. `ChangeReceipts` renders one collapsed count row in both Task Thread and
   Assistant (omitted when empty), preserves disclosure state on new edits,
   and shows localized `"None"` for empty diff values when expanded.

## ASCII UI preview

See `UI-01` and `UI-02` in [plan.md](plan.md#ascii-ui-preview).

```text
Desktop Task Thread:
[<] Fix login redirect     [Conversation* | Details] [Session v] [...]
==[ Confirm action (affected)                [Cancel] [Confirm] ]=====  <- <=25dvh, 2px ink
[> Recent changes (3)]                                                  <- closed initially
[Mounted transcript & composer]

Phone Task Thread (390px):
[<] Fix login... [Details] [...]
==[ Confirm action   Cancel | OK ]==
[> Recent changes (3)]
[Mounted transcript & composer]
```

## Likely files

- `apps/web/components/task-thread/task-thread.tsx`
- `apps/web/components/task-thread/task-thread-header.tsx`
- `apps/web/components/task-thread/task-thread-details.tsx` (new sub-component)
- `apps/web/components/task-thread/task-thread-code-host.tsx`
- `apps/web/components/task-thread/task-thread-outcome.tsx`
- `apps/web/components/assistant-holds/confirmation-card.tsx`
- `apps/web/components/assistant-holds/conversation-holds.tsx`
- `apps/web/components/quick-chat/change-receipts.tsx`
- `apps/web/components/quick-chat/quick-chat-content.tsx`
- `apps/web/src/locales/*/task.json` and `apps/web/src/locales/*/chat.json`
- `apps/web/e2e/tests/task-thread/task-thread.spec.ts`
- `apps/web/e2e/tests/today/goal-task.spec.ts`

## Dependencies

None (Wave 1). Supersedes `docs/plans/task-conversation-space/task-01-focus-conversation.md`.

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test task-thread change-receipt confirmation-card conversation-holds quick-chat-content)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/task-thread/|tests/today/goal-task.spec.ts|tests/in-place-config/')
```

## Results

Pending.
