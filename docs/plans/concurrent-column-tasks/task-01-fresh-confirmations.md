---
id: "01-fresh-confirmations"
title: "Admit fresh confirmations"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-002
acceptance_criteria:
  - AC-TASKS-COLUMN-AUTOMATIONS-002.1
  - AC-TASKS-COLUMN-AUTOMATIONS-002.2
  - AC-TASKS-COLUMN-AUTOMATIONS-002.3
  - AC-TASKS-COLUMN-AUTOMATIONS-002.4
  - AC-TASKS-COLUMN-AUTOMATIONS-002.5
system_design:
  - ../../specs/tasks/system-design/column-automations.md
---

# Task 01: Admit fresh confirmations

## Summary

Allow concurrent new tasks from the manual column path. Keep one accepted launch per displayed revision.

## In scope

Extend existing admission tests first, then change the server and shared dialog together. Update the shared browser scenario and public workflow instructions.

## Out of scope

Live settings, global defaults, other launch modes and scheduler changes.

## Acceptance

- At limit one a fresh confirmation creates B while A remains active. Same-version races produce one launch.
- Button and hint reach confirmation on desktop and phone. Cancel, revoked access, stale data and failed checks cannot launch work.
- Automatic entry and ordinary manual runs still enforce capacity. Preserve task access and history.

## ASCII UI preview

[UI-01](plan.md#ascii-ui-preview) covers AC-TASKS-COLUMN-AUTOMATIONS-002.1 through AC-TASKS-COLUMN-AUTOMATIONS-002.5.

```text
Desktop Checks (1)     Phone [Build] [Checks 1]
        [Run checks]         [Run checks]
        Card A Running       Card A Running
Checking -> [Cancel] [Run checks] -> A + B
Failure  -> [Retry]
```

## Verification

```bash
(cd apps/backend && go test -trimpath -tags fts5 -race ./internal/automation -run ColumnAutomation -count=3)
(cd apps/web && pnpm exec vitest run components/kanban/column-automation.test.tsx)
(cd apps/web && pnpm run typecheck)
(cd apps/web && pnpm e2e:run --host --project chromium tests/kanban/column-automation.spec.ts)
(cd apps/web && pnpm e2e:run --host --no-build --project mobile-chrome tests/kanban/mobile-column-automation.spec.ts)
node scripts/validate-public-docs.mjs
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
git diff --check
```

## Files likely touched

- apps/backend/internal/automation/{column_automation.go,service.go,column_automation_test.go}
- apps/web/hooks/domains/kanban/use-column-automations.ts
- apps/web/components/kanban/column-automation{,.test}.tsx
- apps/web/e2e/helpers/column-automation.ts
- docs/public/tasks-and-workflows.md

## Dependencies

None.

## Risks

An overly broad exemption would bypass automatic limits. Use the server claim and verify negative controls. Avoid real deployment actions in tests.

## Parallelism

sequential

## Inputs

[Manual action requirements](../../specs/tasks/requirements/column-automations.md), [control flow](../../specs/tasks/system-design/column-automations.md#control-flow) and existing columnScenarios.

## Results

All verification commands in [Task 01](task-01-fresh-confirmations.md#verification) passed on 2026-12-18. The original behavior failed the fresh confirmation checks in Go, Vitest and Chromium.

- Go race tests passed three iterations, including stale claims and ordinary manual and automatic capacity controls.
- Six Vitest checks passed. Type checking passed with the installed tsrs binary using an isolated Debian glibc 2.36 loader via TSRS_BINARY.
- Chromium and mobile Chrome each passed both scenarios with Git 2.56.1. A running output remained intact while confirmation created a distinct task at limit one.
- Public documentation validation, specification catalog validation, specification lint and git diff --check passed.
