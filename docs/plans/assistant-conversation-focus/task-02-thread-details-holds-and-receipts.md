---
id: "02-thread-details-holds-and-receipts"
title: "Separate Task Thread Details, unify top-pinned holds, and collapse receipts"
status: done
wave: 2
depends_on:
  - "01-assistant-panel-tabs-and-gestures"
plan: "plan.md"
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-003
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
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
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Task 02: Separate Task Thread Details, unify top-pinned holds, and collapse receipts

## Summary

Reclaim the upper half of both Task Thread and Assistant conversations:
replace the stacked two-row `TaskThreadHeader` with one compact row and an
in-place `Conversation | Details` switch, eliminate the duplicate session
switcher, pin irreversible confirmations consistently at the top of both
surfaces with a 2px ink outline and equal-weight Cancel, and fold
`ChangeReceipts` behind one initially closed session-scoped disclosure.

## In scope

- Convert `TaskThreadHeader` into a single-row compact bar (`Back`, editable
  title with compact outcome indicator, `Conversation | Details` segmented
  control on desktop / toggle button on phones, single `MobileSessionsPicker`,
  and panels/overflow menus).
- Move outcome summary, task description, `WorkflowStepper` + `EditStagesButton`,
  code-host branch/unavailable note, PR/MR status, dependencies, autopilot,
  task graph, share, and usage summary into the in-place `TaskThreadDetails`
  view while keeping `TaskThreadBody` mounted (CSS hidden + `inert`, never
  unmounted) so scroll, active stream, unsent draft, and attachments survive
  toggles.
- Pass `hideSessionsDropdown` from `TaskThreadBody` to `TaskChatPanel` so the
  session switcher renders once.
- Move `ConversationHolds` and `ChangeReceipts` to the top of
  `QuickChatContent` (matching `TaskThread`) inside a shared `max-h-[25dvh]`
  bounded scroll container.
- Standardize `ConfirmationCard` across Task Thread and Assistant to
  `border-2 border-ink-rule`, `variant="outline"` equal-weight `Cancel`,
  paired status icon + label, and AA dark-mode destructive button contrast
  (removing `dark:text-red-300` contrast collisions).
- Collapse `ChangeReceipts` into one initially closed session-scoped disclosure
  (`Recent changes (N)`), omitted when empty, preserving open/closed state on
  new edits, replacing raw `∅` with localized `"None"`, and keeping undo and
  conflict feedback readable.

## Out of scope

Dissolving `ChatStatusBar`, slimming `ChatInputToolbar`, cleaning
`MessageActions`, warm-paper CSS token unification, and Today dashboard changes
(Task 03 or deferred).

## Acceptance

1. Opening a Task Thread shows `Conversation` with a single-row header and one
   session switcher; toggling `Details` reveals outcome, description, stages,
   and code-host/PR/MR links (or offline note) without losing transcript scroll,
   active stream, draft text, or staged attachments.
2. Open `ConfirmationCard` holds pin at the top of both Task Thread and
   Assistant (`<=25dvh`), use `border-2 border-ink-rule` and equal-weight
   `Cancel`/`Confirm` with WCAG AA contrast, and vanish immediately on
   resolution without reserving space.
3. `ChangeReceipts` renders one collapsed count row in both Task Thread and
   Assistant (omitted when empty), preserves disclosure state on new edits,
   and shows localized `"None"` for empty diff values when expanded.

## ASCII UI preview

See `UI-01` and `UI-02` in [plan.md](plan.md#ascii-ui-preview)
(AC-TASKS-COMMAND-CENTER-001.3, AC-TASKS-COMMAND-CENTER-001.6,
AC-TASKS-COMMAND-CENTER-003.1, AC-TASKS-COMMAND-CENTER-003.2,
AC-TASKS-COMMAND-CENTER-004.9).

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

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test task-thread change-receipt confirmation-card conversation-holds quick-chat-content)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/task-thread/|tests/today/goal-task.spec.ts|tests/in-place-config/')
```

## Files likely touched

- `apps/web/components/task-thread/task-thread.tsx`
- `apps/web/components/task-thread/task-thread-header.tsx`
- `apps/web/components/task-thread/task-thread-details.tsx` (new)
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

`01-assistant-panel-tabs-and-gestures` (shared `locales/*/chat.json` and Assistant frame).

## Risks

- Hiding `TaskThreadBody` during `Details` toggle must use CSS `hidden` plus
  `inert` so hidden controls cannot trap keyboard focus while DOM/draft state
  stays mounted.
- E2E tests that read stage controls or change receipts directly on Task Thread
  or Assistant load will need to open `Details` or expand `Recent changes` first.

## Parallelism

`sequential`

## Inputs

- `docs/specs/tasks/requirements/ai-native-command-center.md` (`REQ-TASKS-COMMAND-CENTER-001`, `003`, `004`)
- `docs/specs/tasks/system-design/ai-native-command-center.md` (`Change journal and undo`, `Irreversible action hold`, `Task Thread`)

## Results

Implemented `TaskThreadDetails`, single-row `TaskThreadHeader` with in-place `Conversation | Details` switch (mounted `TaskThreadBody` hidden via CSS `hidden` + `inert`), single session picker (`hideSessionsDropdown`), top-pinned `ConversationHolds` (`max-h-[25dvh]`) in both `TaskThread` and `QuickChatContent`, standardized `ConfirmationCard` (`border-2 border-ink-rule`, outline `Cancel`, AA dark destructive `Confirm`), collapsed session-scoped `ChangeReceipts` (`Recent changes (N)`, localized `None`), and updated `apps/web/e2e/tests/task-thread/task-thread.spec.ts` and `apps/web/e2e/tests/today/goal-task.spec.ts`.

Verified:
- Targeted unit tests: `pnpm exec vitest run components/task-thread/ components/assistant-holds/ components/quick-chat/change-receipt.test.tsx` (all passed; included in 262-file / 2,716-test run with 0 failures).
- Static checks: `pnpm --dir apps/web run i18n:check` (pass), `pnpm --dir apps/web run lint` (0 warnings, 0 errors across 9,520 files), `NODE_OPTIONS="--max-old-space-size=8192" pnpm --dir apps/web exec tsc --noEmit` (0 errors), `pnpm --dir apps/web run build` (pass).
- Playwright E2E blocker: attempted `pnpm --dir apps/web run e2e:run --host -- --project=chromium tests/task-thread/task-thread.spec.ts`; backend, web, and fixture plugin compiled cleanly, then `e2e/fixtures/test-base.ts:280` failed because host `git 2.25.1` lacks `git init -b main` (no Docker daemon on host). Run in CI or a `git >= 2.28` environment.
