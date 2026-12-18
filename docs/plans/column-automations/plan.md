---
created: 2026-12-17
status: draft
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-001
  - REQ-TASKS-COLUMN-AUTOMATIONS-002
  - REQ-TASKS-COLUMN-AUTOMATIONS-003
system_design:
  - ../../specs/tasks/system-design/column-automations.md
legacy_specs: []
---

# Workflow column automations

## Overview

Establish server admission first. Deliver manual release controls before enabling automatic entry, which has different execution counts and recovery rules.

## Scope

### In scope

Step links, move hints, confirmation, progress, recovery and per-card entry on desktop and phone.

### Out of scope

Live configuration, release scripts, branch selection, agent consent policy and automatic release progression.

## Technical approach

Follow the [design](../../specs/tasks/system-design/column-automations.md) and [admission decision](../../decisions/2026-12-17-column-automation-admission.md). Use automation_triggers with a workflow_step type and add durable attempt records. Check WorkflowStepLocator and revision before Service.FireTrigger. Extend wsManualTrigger for conditional submissions. Capture task_step_transitions IDs at commit for automatic mode. Reuse ColumnHeader and swipeable-columns.tsx with one shared row and existing run history and task navigation.

## ASCII UI preview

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

Placement, mode, confirmation and navigation are required. Copy and spacing are illustrative. Check both layouts against the mapped E2E scenarios below.

## Tests

Proposed cases under apps/backend/internal and apps/web respectively.

| Criteria | File and method | Evidence |
| --- | --- | --- |
| AC-TASKS-COLUMN-AUTOMATIONS-001.1, AC-TASKS-COLUMN-AUTOMATIONS-001.3 | automation/column_automation_test.go TestColumnAutomationBinding | Migration, round trip, stale revision, foreign workspace, revocation and unlink |
| AC-TASKS-COLUMN-AUTOMATIONS-002.1, AC-TASKS-COLUMN-AUTOMATIONS-002.2, AC-TASKS-COLUMN-AUTOMATIONS-002.3 | automation/column_automation_test.go TestColumnAutomationAdmission | Two connections, pause before publication, restart, replay, cancellation, unknown delivery, waiting task after run success and terminal release |
| AC-TASKS-COLUMN-AUTOMATIONS-001.2, AC-TASKS-COLUMN-AUTOMATIONS-001.3, AC-TASKS-COLUMN-AUTOMATIONS-002.1, AC-TASKS-COLUMN-AUTOMATIONS-002.2, AC-TASKS-COLUMN-AUTOMATIONS-002.3 | components/kanban/column-automation.test.tsx "manual lifecycle" | Hint coalescing, cancellation, denial, status and navigation after reconnect |
| AC-TASKS-COLUMN-AUTOMATIONS-003.1, AC-TASKS-COLUMN-AUTOMATIONS-003.2 | task/service/column_automation_test.go TestColumnAutomationEntry | Single and bulk moves, API and UI provenance, pause, restart, concurrent replay, revoked owner, departure, re-entry, output exclusion and capacity skip |
| AC-TASKS-COLUMN-AUTOMATIONS-003.1 | components/kanban/column-automation.test.tsx "automatic mode" | Explain fan-out before opt-in and link to history |

## E2E tests

Use apps/web/e2e/tests/kanban/column-automation.spec.ts on chromium and mobile-column-automation.spec.ts on mobile-chrome with isolated mock execution.

- UI-01 "stage four and start once" covers AC-TASKS-COLUMN-AUTOMATIONS-001.1, AC-TASKS-COLUMN-AUTOMATIONS-001.2, AC-TASKS-COLUMN-AUTOMATIONS-001.3, AC-TASKS-COLUMN-AUTOMATIONS-002.1, AC-TASKS-COLUMN-AUTOMATIONS-002.2, AC-TASKS-COLUMN-AUTOMATIONS-002.3. Bind two manual actions, move four cards, cancel once, confirm once, observe waiting after reload, follow the task and verify zero production runs. Check keyboard, touch and disabled states.
- UI-02 "move into checks" covers AC-TASKS-COLUMN-AUTOMATIONS-003.1, AC-TASKS-COLUMN-AUTOMATIONS-003.2. Enable after cards exist, move two new cards, inspect attempts and replay one delivery. Verify no recursive launch.

## Work orders

- [ ] [Admit and reconcile manual column actions](task-01-admission.md)
- [ ] [Expose manual actions and task progress](task-02-board.md)
- [ ] [Enable explicit per-card entry dispatch](task-03-entry.md)

Run sequentially. In a fresh worktree install dependencies with (cd apps && pnpm install --frozen-lockfile) before package commands. Use KANDEV_TEST_POSTGRES_DSN for isolated PostgreSQL coverage alongside SQLite.

## Verification results

Pending. Record actual implementation checks in each work order. Repeat catalog, lint, PR coverage and diff checks at completion.

## Risks

Delayed history can resemble launch failure. A successful automation may leave a waiting task. Automatic mode can fan out on bulk moves.
