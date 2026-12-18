---
created: 2026-12-18
status: implemented
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-002
system_design:
  - ../../specs/tasks/system-design/column-automations.md
legacy_specs: []
---

# Concurrent manual column tasks

## Overview

Allow one new task per freshly confirmed manual column action. This replaces the busy dialog behavior in the earlier fixed-button plan. Keep the existing one-launch-per-revision decision.

## Scope

### In scope

Manual column buttons and move hints, server admission, shared desktop and phone tests and the workflow guide.

### Out of scope

Changing saved settings, automatic entry, ordinary manual runs, retries and executor capacity.

## Technical approach

Follow [Control flow](../../specs/tasks/system-design/column-automations.md#control-flow). First narrow the capacity exception in service.go and remove the busy veto in column_automation.go while preserving claimColumn revision checks. Then route validated manual checks to ready in use-column-automations.ts and remove the unreachable active branch in column-automation.tsx. Reuse the existing confirmation and automatic history. No new fields or settings.

## ASCII UI preview

UI-01 applies to AC-TASKS-COLUMN-AUTOMATIONS-002.1 through AC-TASKS-COLUMN-AUTOMATIONS-002.5.

```text
Desktop  Checks (1)               Phone  [Build] [Checks 1]
         [Run checks]                    [Run checks]
         Card A  Running                 Card A  Running
Button or move hint -> Checking -> Checks / Run checks
                                   [Cancel] [Run checks]
Failed check -> [Retry]            Submitting -> disabled
Confirmed -> Card A Running + Card B newly created
```

Keep placement and confirmation on both screens. Labels are illustrative. Keep stale actions unavailable and require a fresh check after uncertain delivery.

## Tests

- AC-TASKS-COLUMN-AUTOMATIONS-002.2 and AC-TASKS-COLUMN-AUTOMATIONS-002.5 in apps/backend/internal/automation/column_automation_test.go, TestColumnAutomationAdmission and TestColumnAutomationEntry. Race two clients on one revision, then admit a fresh revision at limit one. Check stale replay and capped automatic and ordinary manual controls.
- AC-TASKS-COLUMN-AUTOMATIONS-002.1, AC-TASKS-COLUMN-AUTOMATIONS-002.3 and AC-TASKS-COLUMN-AUTOMATIONS-002.4 in apps/web/components/kanban/column-automation.test.tsx. Adapt the manual label case to “confirms a fresh task while busy”. Cover both entry points, cancel, stale state, lost access and uncertain responses.

## E2E tests

UI-01 covers AC-TASKS-COLUMN-AUTOMATIONS-002.1 through AC-TASKS-COLUMN-AUTOMATIONS-002.5 in tests/kanban/column-automation.spec.ts (chromium) and tests/kanban/mobile-column-automation.spec.ts (mobile-chrome). Update the shared manual scenario to leave A running at limit one, reload, cancel once, then confirm B. Assert distinct task IDs and no third launch. Retain automatic checks.

## Work orders

- [x] [Task 01: Admit fresh confirmations](task-01-fresh-confirmations.md)

## Verification results

All verification commands in [Task 01](task-01-fresh-confirmations.md#verification) passed on 2026-12-18. The original behavior failed the fresh confirmation checks in Go, Vitest and Chromium.

- Go race tests passed three iterations, including stale claims and ordinary manual and automatic capacity controls.
- Six Vitest checks passed. Type checking passed with the installed tsrs binary using an isolated Debian glibc 2.36 loader via TSRS_BINARY.
- Chromium and mobile Chrome each passed both scenarios with Git 2.56.1. A running output remained intact while confirmation created a distinct task at limit one.
- Public documentation validation, specification catalog validation, specification lint and git diff --check passed.

## Risks

Separate confirmations can launch overlapping deployments. The automation limit no longer protects manual column actions. Document that consequence before release.
