---
id: "03-task-updates"
title: "Mark new replies and changed task states"
status: done
wave: 2
depends_on: [02-task-panel]
plan: "plan.md"
requirements:
  - REQ-TASKS-TASK-UNREAD-DOT-001
acceptance_criteria:
  - AC-TASKS-TASK-UNREAD-DOT-001.1
  - AC-TASKS-TASK-UNREAD-DOT-001.3
  - AC-TASKS-TASK-UNREAD-DOT-001.5
  - AC-TASKS-TASK-UNREAD-DOT-001.7
  - AC-TASKS-TASK-UNREAD-DOT-001.8
  - AC-TASKS-TASK-UNREAD-DOT-001.9
  - AC-TASKS-TASK-UNREAD-DOT-001.13
  - AC-TASKS-TASK-UNREAD-DOT-001.14
  - AC-TASKS-TASK-UNREAD-DOT-001.15
  - AC-TASKS-TASK-UNREAD-DOT-001.16
  - AC-TASKS-TASK-UNREAD-DOT-001.17
  - AC-TASKS-TASK-UNREAD-DOT-001.19
  - AC-TASKS-TASK-UNREAD-DOT-001.20
  - AC-TASKS-TASK-UNREAD-DOT-001.21
  - AC-TASKS-TASK-UNREAD-DOT-001.22
  - AC-TASKS-TASK-UNREAD-DOT-001.23
system_design:
  - ../../specs/tasks/system-design/task-unread-dot.md
---

# Mark new replies and changed task states

## Summary

Make updates visible without visiting each task. Combine message unread state and meaningful status changes on all four sources, acknowledging each independently.

## Scope and likely files

In apps/backend update internal/user/{models,dto,store,service} and internal/settingscatalog for the default-on setting. Reuse the existing status projection. In apps/web update lib/ssr/user-settings.ts, settings state and settings UI, components/task/task-unread-dot-visibility.ts, task-switcher-row.tsx, app/tasks/rich-task-list-row.tsx, components/today-inbox/today-task-row.tsx and components/kanban-card.tsx. Consume the panel identity from order 02. Add bounded status comparison at accepted store updates. Cover every locale and generated settings inventory.

## Out of scope

No global message cursor rewrite, OS notification, read counts, individual transcript fetching per row, implicit dismissal or server synchronization of browser status acknowledgements.

## Acceptance and tests

1. Extend sqlite_test.go settings cases for new and legacy payloads, explicit opt-out and delay preservation. Verify SSR, fresh install and reload agree.
2. Extend task-unread-dot-visibility.test.ts and a focused task-update-state.test.ts for initial baseline, late events, reversal, stale read, sibling sessions, identity boundaries and disabled state.
3. Extend both task-unread-dot browser suites for all four sources, actions surviving view, failed load, hidden page, reload, label, row height and touch targets.

## ASCII UI preview

[Combined preview](plan.md#ascii-ui-preview)

### UI-03. Task rows before and after reading, desktop and phone

```text
Before viewing                 After viewing Build
* Build       [?] Needs input    Build       [?] Needs input
* Tests       [!] Failed       * Tests       [!] Failed
* Deploy          Done         * Deploy          Done
  Docs            Idle           Docs            Idle
```

Use one fixed-size update dot (*) by the title. [?] and [!] represent independent
action and failure icons. Reading clears only viewed evidence after the display delay.
Keep a single touch row and truncate the title before dropping indicators.
Use localized names for updates, unread replies or both. The board uses the same
leading group inside its card. No extra phone column.

Coverage: AC-TASKS-TASK-UNREAD-DOT-001.1 through .23. See the work order for exact cases.

## Verification

Run from repository root. Extend existing cases first and run changed cases before production edits.

```bash
set -e
(cd apps/backend && go test -trimpath -tags fts5 ./internal/user/store ./internal/user/service ./internal/task/statussummary -run 'Unread|TaskUpdateDot')
(cd apps/web && pnpm exec vitest run components/task/task-unread-dot-visibility.test.ts components/task/task-switcher-unread-dot.test.tsx components/task/use-unread-dot-linger.test.ts lib/state/task-update-state.test.ts && pnpm run i18n:check && pnpm run typecheck)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/task/(mobile-)?task-unread-dot.spec.ts')
```

## Dependencies

02-task-panel.

## Risks

Old false values include implicit defaults. Use one new effective setting with a documented default and preserve the ability to turn it off. Never infer a change from summary revision alone.

## Results

Implemented the default-on preference and scoped status observations. Store tests verified upgrade and opt-out. Chromium verified status changes and background replies clear on viewing.
