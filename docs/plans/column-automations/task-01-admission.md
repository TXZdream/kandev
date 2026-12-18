---
id: "01-admission"
title: "Admit and reconcile manual column actions"
status: in_progress
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-001
  - REQ-TASKS-COLUMN-AUTOMATIONS-002
acceptance_criteria:
  - AC-TASKS-COLUMN-AUTOMATIONS-001.1
  - AC-TASKS-COLUMN-AUTOMATIONS-001.3
  - AC-TASKS-COLUMN-AUTOMATIONS-002.1
  - AC-TASKS-COLUMN-AUTOMATIONS-002.2
  - AC-TASKS-COLUMN-AUTOMATIONS-002.3
system_design:
  - ../../specs/tasks/system-design/column-automations.md
---

# Task 01: Admit and reconcile manual column actions

## Summary

Provide authorized binding CRUD, board reads and conditional dispatch. Keep on_entry unavailable until Task 03.

## In scope

Add workflow_step validation, trigger round trips, read projection and durable claims. Extend wsManualTrigger with opt-in context and preserve ordinary callers. Cover migration replay, concurrent connections, permission loss and run-to-task reconciliation.

## Out of scope

Rendering and automatic dispatch.

## Acceptance

- One binding survives rename and reload without altering unrelated triggers.
- Racing confirmations and restart resolve to one claim, including a waiting output after launch success.
- Reject stale, disabled or unauthorized requests and retain uncertain claims without replay.

## Verification

```bash
(cd apps/backend && go test -trimpath -tags fts5 -race ./internal/automation ./internal/task/service -run ColumnAutomation -count=1)
make -C apps/backend sqlguard
(cd apps/backend && go test -race ./internal/persistence/storeconformance -count=1)
```

## Files likely touched

- `apps/backend/internal/automation/models.go`
- `apps/backend/internal/automation/trigger_registry.go`
- `apps/backend/internal/automation/handlers.go`
- `apps/backend/internal/automation/service.go`
- `apps/backend/internal/automation/store.go`
- `apps/backend/internal/automation/column_automation_test.go`

## Dependencies

None

## Risks

A delayed run row could be mistaken for a failed launch. Exercise the publication gap on both SQL engines.

## Parallelism

sequential

## Inputs

[Requirements](../../specs/tasks/requirements/column-automations.md) and [design](../../specs/tasks/system-design/column-automations.md) for the IDs above. Follow the [test matrix](plan.md#tests) and existing handlers_test.go and dedup_race_test.go patterns.

## Results

Pending. Record lifecycle evidence for pause, restart, replay, stale ownership, concurrency and entry paths using the test matrix.
