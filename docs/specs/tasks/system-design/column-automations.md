---
status: current
system: tasks
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-001
  - REQ-TASKS-COLUMN-AUTOMATIONS-002
  - REQ-TASKS-COLUMN-AUTOMATIONS-003
---

# Workflow column automations

## Purpose and boundaries

[Column actions](../requirements/column-automations.md) belong to workflow steps. Reuse [automation settings](../../office/requirements/automations-settings.md), [runs](../../office/requirements/automation-runs.md) and [transition identities](../requirements/workflow-task-step-transition-ledger.md). Keep the existing automation prompt, destination and launch authority. A board filter cannot define release membership.

## Requirement mapping

| Requirement | Design section |
| --- | --- |
| REQ-TASKS-COLUMN-AUTOMATIONS-001 | [Components and responsibilities](#components-and-responsibilities) |
| REQ-TASKS-COLUMN-AUTOMATIONS-002 | [Control flow](#control-flow) |
| REQ-TASKS-COLUMN-AUTOMATIONS-003 | [Entry dispatch](#entry-dispatch) |

## Components and responsibilities

The step editor lists same-workspace, same-workflow task automations targeting this exact step. Only support ordinary new-task destinations with readable history. Exclude managed, continuation and conversation targets. Allow one binding per automation. Show each configured action once, ordered by label then ID. Keep a disabled action visibly disabled. A missing reference is repairable in settings. Changing the destination requires unlinking first.

Use a shared board hook and action row. Mount below ColumnHeader in kanban-column.tsx and above cards in swipeable-columns.tsx where hideHeader bypasses it. Keep the row outside drag activators and account for its height in virtualization. Preserve existing visibility filters. Use native buttons, focus return, live status, wrapped labels, touch targets and i18next for every supported locale. Treat configured labels as plain user data. Show one coalesced hint per destination after successful local moves, with a shortcut to the same confirmation. Never infer a move from hydration.

## Data and contracts

Add a workflow_step trigger in internal/automation/models.go and trigger_registry.go using automation_triggers.config with workflow_id, step_id, mode (manual or on_entry) and optional label falling back to the automation name. Validate exact identity with WorkflowStepLocator, trigger revision and ownership on save and use. Reject unknown modes and duplicate links transactionally. Keep schedule flags independent. Preserve existing trigger types and handle new config explicitly in export without portable live IDs. A client lacking support cannot silently erase an unfamiliar trigger.

Expose a batched, permission-filtered board read by workspace and workflow IDs returning step, automation and trigger IDs, revision, label, mode, availability, last attempt, active operation and accessible run/task references. Include an opaque version for conditional submission. Keep API clients and state below React components. Reconcile on run/task updates, reconnect and board focus. Bound refresh during pending dispatch using the timing pattern in components/runs/use-manual-trigger.ts. No per-column timers.

## Control flow

1. Present the full automation name and step. Explain one run uses saved inputs and any later release approvals remain separate. A cancel or dismissed dialog sends no request.
2. Extend automation.trigger with optional column context (trigger ID, expected trigger revision and the standard request ID). Preserve the legacy wsManualTrigger path for callers without context. Validate current membership, mode, authorization and enabled state server-side. Resolve all other fields from storage.
3. Serialize admission per binding. Use Service.FireTrigger and atomically claim the displayed version during its run insertion. Reuse a stable dedup key for the claim and correlate by that key to automation_runs.task_id. The existing manual message ID alone cannot collapse distinct clients. Losing callers receive the current state. Check active runs and their unfinished output tasks, including launches from settings. Keep ordinary settings concurrency rules unchanged.
4. Show starting until correlated. Prefer the linked task and session for progress, including waiting for input after run success. Use the actual task title for version text. Never select the newest card by title. Link to run history when no task is accessible. Release the claim on definitive skip, failed launch without work, cancellation or terminal task, rotating the version. Preserve last outcome and link.

## Entry dispatch

Only explicitly enabled on_entry bindings consume committed human moves through the shared single and bulk move paths. Carry the immutable task_step_transitions ID and binding revision from the move, including API moves with authenticated user provenance. Exclude creation, automated actors, same-step sorting, queued work before actual admission, output tasks from this binding and unknown origins. Do not dispatch from browser effects. Use the immutable transition ID returned by the committed move and dispatch synchronously under the original authenticated context. Recheck current step, latest entry identity, revision, workspace access and execution permissions before launch. Use the binding and transition ID as the durable dedup key. Pass source task ID as structured trigger data. Respect concurrency skips and expose individual outcomes in history. Never replay a skipped card when capacity returns.

## Failure and recovery

A failed move creates no attempt. Failed launch leaves the move intact. Show skipped reasons and a safe recovery link. On timeout, read by operation identity before offering further action. Reload recorded runs and output tasks on restart. A process crash after move commit and before admission can interrupt the entry attempt. No historical scanner replays user authority. Surface unknown publication with refresh and history. Never time out a running task into a new launch. Removing a binding rejects stale submissions, leaving started work accessible through history.

## Persistence

Service.admitTriggerLocked already persists automation_runs before publication. Store.CreateRun compares and increments the manual trigger revision in the same SQL transaction as insertion. Trigger changes and unlink invalidate stale dialogs. Automatic entry validates the current task, latest ledger row, binding age and retained run data under the automation writer lock. No schema migration or backfill is needed. Entry replay protection uses retained run history and the single committed move callback.

## Security

Require workflow edit and automation management rights for binding changes. Check existing manual execution rights at submission and dispatch. For entry, require both the mover's run permission and valid automation authority. Treat unverified provenance as ineligible. Do not expose prompts, credentials or inaccessible task metadata. A button starts an automation only. Production and integration use separate manual bindings with separate confirmation dialogs.

## Observability

Record binding, operation, transition and run IDs with outcome and bounded reason codes in structured logs. Keep identifiers out of metric labels. Separate accepted, skipped, uncertain and task terminal outcomes. Never log prompts or secrets.

## Related decisions

- [Column automation admission](../../../decisions/2026-12-17-column-automation-admission.md)

- [Explicit completion signals](../../../decisions/0015-explicit-completion-signal-for-auto-advance.md) govern progression independently of launch status.

## Implementation plans

- [Column automations](../../../plans/column-automations/plan.md)
