---
id: task-06-in-place-config-and-system-setup
title: In-place configuration overlays and System Setup
status: pending
wave: 3
depends_on:
  - task-01-assistant-parity-and-change-journal
  - task-03-visual-world-and-shell
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-004.1
  - AC-TASKS-COMMAND-CENTER-004.2
  - AC-TASKS-COMMAND-CENTER-004.3
  - AC-TASKS-COMMAND-CENTER-004.5
  - AC-TASKS-COMMAND-CENTER-004.6
  - AC-TASKS-COMMAND-CENTER-004.7
  - AC-TASKS-COMMAND-CENTER-005.5
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Work Order 06: In-place configuration overlays and System Setup

## Summary

Daily configuration opens on the object the user is looking at and produces
the same receipt and undo as the assistant. `/settings/*` collapses to one
`/setup` page with redirects.

## Scope

- Overlays in `apps/web/components/in-place-config/`: workflow stages and
  instructions, workspace defaults, repository selection; desktop sheet, phone
  drawer; scope label next to apply; journaled endpoints; receipt with undo.
- Entry points: board column header, task header stage chip, task card chips,
  inbox overflow menu.
- `/setup` single page with four sections; return-to-route and draft
  preservation via `SettingsNavigationProvider`.
- Redirect table for every moved `/settings/*` path.

## ASCII UI preview

See [plan.md UI-05, UI-06](plan.md#ui-05-in-place-overlay-desktop-sheet--phone-drawer).

```text
| Workflow: Delivery        [x] |
| 1 Plan  2 Build  3 QA review  |
| [+ Add stage]                 |
| Scope: This workspace [Apply] |
```

## Exclusions

- Rewriting integration OAuth pages; they move under `/setup` unchanged.

## Implementation acceptance conditions

1. Adding a stage from the board header applies without leaving the board,
   keeps composer text, and can be undone from the receipt.
2. Every former `/settings/*` URL lands on a working overlay or `/setup`
   section.

## Verification commands

```bash
cd apps && pnpm --filter @kandev/web test -- in-place-config settings-redirects
cd apps && pnpm --filter @kandev/web e2e -- in-place-config.spec.ts
```

## Likely files and dependencies

- `apps/web/components/in-place-config/` (new)
- `apps/web/src/spa-routes.tsx`, settings route components

## Results

Not started.
