---
id: "02-board"
title: "Expose manual actions and task progress"
status: done
wave: 2
depends_on: ["01-admission"]
plan: "plan.md"
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-001
  - REQ-TASKS-COLUMN-AUTOMATIONS-002
acceptance_criteria:
  - AC-TASKS-COLUMN-AUTOMATIONS-001.1
  - AC-TASKS-COLUMN-AUTOMATIONS-001.2
  - AC-TASKS-COLUMN-AUTOMATIONS-001.3
  - AC-TASKS-COLUMN-AUTOMATIONS-002.1
  - AC-TASKS-COLUMN-AUTOMATIONS-002.2
  - AC-TASKS-COLUMN-AUTOMATIONS-002.3
system_design:
  - ../../specs/tasks/system-design/column-automations.md
---

# Task 02: Expose manual actions and task progress

## Summary

Connect step settings and both board layouts to the manual contract. Let the user start and reopen the resulting work without leaving the board to find an automation.

## In scope

Add settings, localized move feedback, confirmation, accessible status and exact task navigation. Reconcile run events and task state. Document setup and separate production confirmation in public workflow docs.

## Out of scope

Automatic dispatch and any production deployment.

## Acceptance

- Configure, rename and unlink on desktop and phone. Existing unbound steps stay unchanged.
- Four moves produce one visible action and zero runs until confirmation. Cancel and rejected moves have no launch effect.
- Verify keyboard, swipe, revoked access, disabled, pending, skipped, uncertain, failed, waiting and terminal states after reload.

## ASCII UI preview

[Full preview](plan.md#ascii-ui-preview) covers AC-TASKS-COLUMN-AUTOMATIONS-001.1, AC-TASKS-COLUMN-AUTOMATIONS-001.2, AC-TASKS-COLUMN-AUTOMATIONS-001.3, AC-TASKS-COLUMN-AUTOMATIONS-002.1, AC-TASKS-COLUMN-AUTOMATIONS-002.2, AC-TASKS-COLUMN-AUTOMATIONS-002.3 in the desktop and phone scenarios below. Layout and control order are required. Labels are illustrative.

UI-01 Step settings and manual action
```text
Settings > Integration > Column action
[Cut release v]  Label [Start integration]  Manual   [Save] [Unlink]
Desktop before    Integration (4)
Desktop after     Integration (4)        Ready for production (1)
                  [Start integration]    [Deploy to production]
Move hint         Card moved to Integration. [Start integration]
Confirm           Integration / Cut release / One run with saved inputs
                  [Cancel] [Start integration]
Phone             [Staging] [Integration 4] [Ready]
                  [Start integration]
                  + First card
States            Loading | Disabled | Starting... | Skipped: busy
                  1.1.4 Waiting for input [Open task]
                  Delivery unknown [Refresh] [History]
                  Failed [Details] | Completed [Open task] [Start again]
```
Keep the action above the cards, including in a visible empty column. An unbound step has no extra row. Use the same dialog on phone with stacked controls.

## Verification

```bash
(cd apps/web && pnpm exec vitest run components/kanban/column-automation.test.tsx components/runs/use-manual-trigger.test.ts)
(cd apps/web && pnpm run typecheck)
(cd apps/web && pnpm e2e:run --host --project chromium tests/kanban/column-automation.spec.ts)
(cd apps/web && pnpm e2e:run --host --no-build --project mobile-chrome tests/kanban/mobile-column-automation.spec.ts)
```

## Files likely touched

- `apps/web/components/settings/workflow-pipeline-editor-panels.tsx`
- `apps/web/components/kanban-column.tsx`
- `apps/web/components/kanban/swipeable-columns.tsx`
- `apps/web/hooks/domains/kanban/use-workflow-step-move.ts`
- `apps/web/lib/api/domains/automation-api.ts`
- `apps/web/components/kanban/column-automation.test.tsx`
- `apps/web/e2e/tests/kanban/column-automation.spec.ts`
- `apps/web/e2e/tests/kanban/mobile-column-automation.spec.ts`

## Dependencies

01-admission

## Risks

A hidden phone header or stale workflow response can associate the wrong action. Test tab changes and long labels.

## Parallelism

sequential

## Inputs

[Requirements](../../specs/tasks/requirements/column-automations.md) and [design](../../specs/tasks/system-design/column-automations.md) for the IDs above. Follow the [test matrix](plan.md#tests) and existing use-manual-trigger.test.ts and mobile-kanban-navigation.spec.ts patterns.

## Results

Type checking passed using the installed musl TSRS_BINARY. The targeted Vitest checks passed, including manual state, eligibility, swimlane and rendering regressions. Chromium and mobile Chrome each passed manual and automatic flows with the production SPA, including cancel, confirm, reload and exact run counts. The tests seed links through the WebSocket API. Settings editing, keyboard interaction and access revocation were not independently exercised in the browser.
