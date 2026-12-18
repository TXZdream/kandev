---
id: "03-entry"
title: "Enable explicit per-card entry dispatch"
status: pending
wave: 3
depends_on: ["02-board"]
plan: "plan.md"
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-003
acceptance_criteria:
  - AC-TASKS-COLUMN-AUTOMATIONS-003.1
  - AC-TASKS-COLUMN-AUTOMATIONS-003.2
system_design:
  - ../../specs/tasks/system-design/column-automations.md
---

# Task 03: Enable explicit per-card entry dispatch

## Summary

Expose the opt-in mode only when server dispatch and history work together. Preserve manual release behavior.

## In scope

Capture committed human moves, validate provenance and revision, deduplicate attempts, render per-card outcomes and document bulk behavior. Exercise individual and bulk moves through UI and API.

## Out of scope

Historical backfill, automatic production configuration and agent-originated moves.

## Acceptance

- One attempt per eligible transition survives restart and replay. A fresh re-entry has its own identity.
- Ignore creation, reorder, rejected moves, stale revisions and automated feedback. Record skips without rolling back moves.
- Show the bulk warning before opt-in and expose history on both layouts.

## ASCII UI preview

[Full preview](plan.md#ascii-ui-preview) covers AC-TASKS-COLUMN-AUTOMATIONS-003.1, AC-TASKS-COLUMN-AUTOMATIONS-003.2 in the desktop and phone scenarios below. Layout and control order are required. Labels are illustrative.

UI-02 Automatic mode
```text
Settings > Checks > Column action
Mode [On entry v]   One attempt per moved card. Four cards mean four attempts.
[Cancel] [Enable on entry]
Desktop  Checks (4)  Automatic on entry [History]
Phone    [Build] [Checks 4]
         Automatic on entry [History]
History  Card A: Started [Open task]   Card B: Skipped [Details]
```
Replace the manual button with a read-only mode indicator and history link. Never use the production example for automatic mode.

## Verification

```bash
(cd apps/backend && go test -trimpath -tags fts5 -race ./internal/automation ./internal/task/service -run ColumnAutomation -count=1)
(cd apps/web && pnpm exec vitest run components/kanban/column-automation.test.tsx components/runs/use-manual-trigger.test.ts)
(cd apps/web && pnpm run typecheck)
(cd apps/web && pnpm e2e:run column-automation.spec.ts --project=chromium --project=mobile-chrome)
```

## Files likely touched

- `apps/backend/internal/task/service/service_workflow.go`
- `apps/backend/internal/task/repository/sqlite/step_transitions.go`
- `apps/backend/internal/automation/service.go`
- `apps/backend/internal/task/service/column_automation_test.go`
- `apps/web/components/settings/workflow-pipeline-editor-panels.tsx`
- `apps/web/components/kanban/column-automation.test.tsx`
- `apps/web/e2e/tests/kanban/column-automation.spec.ts`
- `apps/web/e2e/tests/kanban/mobile-column-automation.spec.ts`

## Dependencies

02-board

## Risks

Delayed delivery could run after revocation or task departure. Verify the latest committed identity before dispatch.

## Parallelism

sequential

## Inputs

[Requirements](../../specs/tasks/requirements/column-automations.md) and [design](../../specs/tasks/system-design/column-automations.md) for the IDs above. Follow the [test matrix](plan.md#tests) and existing service_bulk_move_concurrency_test.go and step_transition_records_test.go patterns.

## Results

Pending. Record lifecycle evidence for pause, restart, replay, stale ownership, concurrency and entry paths using the test matrix.
