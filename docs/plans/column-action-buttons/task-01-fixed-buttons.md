---
id: "01-fixed-buttons"
title: "Keep manual column actions visible and check on click"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-002
system_design:
  - ../../specs/tasks/system-design/column-automations.md
acceptance_criteria:
  - AC-TASKS-COLUMN-AUTOMATIONS-002.1
  - AC-TASKS-COLUMN-AUTOMATIONS-002.2
  - AC-TASKS-COLUMN-AUTOMATIONS-002.3
  - AC-TASKS-COLUMN-AUTOMATIONS-002.4
  - AC-TASKS-COLUMN-AUTOMATIONS-002.5
---

# Fixed buttons and guarded launch

## Summary

Show the configured manual action regardless of history. Check live work at click and submission.

## In scope

Update both manual entry points, SQL activity selection, dialog, supported locales, public guidance and regression tests.

## Out of scope

Changing automatic dispatch, editing old tasks or releasing production.

## Acceptance

- UI-01 keeps one named primary button across all manual states on desktop and phone. Preserve card status and automatic mode.
- The button and move hint both check before confirmation. Active work, uncertainty and permission loss produce zero launches.
- Terminal waiting history permits one confirmed run. Competing clients cannot create duplicates.

## ASCII UI preview

[Full preview](plan.md#ascii-ui-preview)

UI-01 Manual action and click outcomes, AC-TASKS-COLUMN-AUTOMATIONS-002.1 through AC-TASKS-COLUMN-AUTOMATIONS-002.5

~~~text
Before   Integration (4)              Ready (2)
         [Cut release | Waiting]      [Release 1.1.4 | Waiting]

Desktop  Integration (4)              Ready (2)
         [ > Cut release ]            [ > Deploy ]
         + Candidate A                + Release 1.1.4 | Waiting

Phone    [Staging] [Integration 4] [Ready]
         [         > Cut release         ]
         + Candidate A

Dialog   Checking...
Ready    Integration / Cut release   [Cancel] [Confirm]
Active   Existing operation          [Cancel] [Open task]
Error    Cannot verify               [Cancel] [Retry check]
~~~

One primary button per manual link above the cards is required. Use the play icon and keep the name stable. Wrap long labels and stack dialog controls on phones. Wording is illustrative. Check both layouts in the browser cases below.

## Verification

From the repository root after dependency installation. Run browser projects sequentially.

~~~bash
(cd apps/backend && go test -trimpath -tags fts5 -race ./internal/automation -run ColumnAutomation -count=3)
(cd apps/web && pnpm exec vitest run components/kanban/column-automation.test.tsx components/kanban-column.render-stability.test.tsx hooks/domains/kanban/use-swimlane-move.test.ts)
(cd apps/web && pnpm run typecheck)
(cd apps/web && pnpm e2e:run --host --project chromium tests/kanban/column-automation.spec.ts)
(cd apps/web && pnpm e2e:run --host --no-build --project mobile-chrome tests/kanban/mobile-column-automation.spec.ts)
node scripts/validate-public-docs.mjs
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
git diff --check
~~~

## Files likely touched

- apps/backend/internal/automation/column_automation.go and column_automation_test.go
- apps/web/components/kanban/column-automation.tsx and column-automation.test.tsx
- apps/web/hooks/domains/kanban/use-column-automations.ts
- apps/web/e2e/helpers/column-automation.ts
- apps/web/src/locales/*/kanban.json
- docs/public/tasks-and-workflows.md

## Dependencies

No preceding work order. Base on codex/column-automations at 1482cfe0bf or a descendant.

## Risks

A successful launch may leave real work running. Check session activity and open runs, including launches from settings. Preserve server-side concurrency and revision checks.

## Parallelism

sequential

## Inputs

[Requirement 002](../../specs/tasks/requirements/column-automations.md) and [control flow](../../specs/tasks/system-design/column-automations.md#control-flow). Use the test matrix in the plan.

## Results

The automation race suite passed three times. All 14 frontend tests passed, along with type checking and targeted linting. Chromium and mobile Chrome each passed the manual and automatic cases in an isolated host build. The manual case covers two bindings, terminal waiting history, cancellation, reload and opening active work. Public documentation, specification validation and whitespace checks passed. Production was untouched.
