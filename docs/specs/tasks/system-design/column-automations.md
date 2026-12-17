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

The step editor lists every authorized workspace candidate and limits selection to compatible automations targeting this exact step. Only support ordinary new-task destinations with readable history. Exclude managed, continuation and conversation targets. Allow one binding per automation. Show each configured action once, ordered by label then ID. Keep a disabled action visibly disabled. A missing reference is repairable in settings. Changing the destination requires unlinking first.

Use a shared board hook and action row. Mount below ColumnHeader in kanban-column.tsx and above cards in swipeable-columns.tsx where hideHeader bypasses it. Keep the row outside drag activators and account for its height in virtualization. Preserve existing visibility filters. Use native buttons, focus return, live status, wrapped labels, touch targets and i18next for every supported locale. Treat configured labels as plain user data. Show one coalesced hint per destination after successful local moves, with a shortcut to the same confirmation. Never infer a move from hydration.

### Link existing automation

In workflow-pipeline-editor-panels.tsx pass the edited workspace, workflow and saved step identity through to ColumnSettings. Keep the section and opener independent of candidate count. Show a save-first hint for a draft step. Keep current bindings and their save and unlink controls outside the picker. Use the existing settings group, a desktop dialog and a phone bottom drawer sharing one selection model. Localize all states and describe disabled rows with visible text and accessible associations.

Reuse the authorized automation list and refresh when opening. Replace eligibleForColumn filtering with a pure classification returning an ordered list of reason keys and safe parameters. Group selectable entries first, then linked and incompatible entries. Sort by name and ID. Resolve destination names only from readable workflows. For a different workflow report that mismatch before considering step identity. Distinguish a missing destination, another step, non-normal task mode, continuation, automatic retries, credential selections, managed ownership and an existing workflow_step trigger. Report every independent blocker. Explain the required setting or where to manage the existing link. Disabled execution alone does not prohibit linking or implicitly enable the automation. If required facts are absent from the authorized projection, expose only safe eligibility flags from the service. Never infer compatibility from redacted fields.

Bind the selection to workspace, workflow, step and automation IDs. Clear it on dismissal or context change. Ignore late reads. Reuse the existing binding form and addTrigger on explicit submission only. Keep manual as the default and show the per-card warning for on-entry mode. The service rechecks access, ownership, credentials, duplicate binding and columnConfig under its existing guards. Refresh after save or conflict. On uncertain delivery read back before offering a deliberate retry. Never create a replacement automation, change its destination or run it.

### Assistant configuration

Register link_column_automation_kandev with the configuration package on the same tool surface as automation creation. Resolve the workspace from the attended principal and require workspace management. Retrieve the automation, workflow and step using authorized services. Share ColumnLinkBlockers with the settings projection. Restrict the tool to manual links and store a confirmation using the existing assistant hold lifecycle. Bind the reviewed resource revision and affected names to the hold. Recheck authority, membership, destination, version and blockers on confirmation. Call AddTrigger with the expected revision checked under the automation lock. Return only link identifiers and mode. Unattended requests and stale confirmations fail closed.

## Data and contracts

Add a workflow_step trigger in internal/automation/models.go and trigger_registry.go using automation_triggers.config with workflow_id, step_id, mode (manual or on_entry) and optional label falling back to the automation name. Validate exact identity with WorkflowStepLocator, trigger revision and ownership on save and use. Reject unknown modes and duplicate links transactionally. Keep schedule flags independent. Preserve existing trigger types and handle new config explicitly in export without portable live IDs. A client lacking support cannot silently erase an unfamiliar trigger.

Expose a batched, permission-filtered board read by workspace and workflow IDs returning step, automation and trigger IDs, revision, label, mode, availability, last attempt, active operation and accessible run/task references. Include an opaque version for conditional submission. Keep API clients and state below React components. Reconcile on run/task updates, reconnect and board focus. Bound refresh during pending dispatch using the timing pattern in components/runs/use-manual-trigger.ts. No per-column timers.

## Control flow

Render one primary Button with IconPlayerPlay and the configured label in ActionRow for each manual binding. Remove the manual status row and the busy and unknown replacements. Leave the automatic indicator and history path intact. Keep disabled permissions and submission locks, visible focus, label wrapping and a 44 px coarse pointer target. Retain the shared header height observer. Task cards and automation history own progress. Do not copy progress onto the header, including as an accessible name.

Route both the local move hint and button through one useColumnAutomations handler. Read listColumnActions afresh on activation, resolve by workspace, step, automation and trigger, and compare revision, mode and access. Discard superseded responses after selection changes, close or unmount. Show checking, errors and retry in the dialog. For active work, link only to the returned authorized task or history. For ready work, show the existing confirmation with step, full name and saved inputs. Only explicit confirmation calls startColumnAction. If the displayed definition changed, dismiss the stale confirmation and request a fresh click.

Use the same columnRunSQL admission predicate for columnActions and claimColumn. Evaluate all candidate runs before picking an active row, then break ties by creation time and ID. Keep the existing protected-creator filter and task access checks.

| Evidence | Click outcome |
| --- | --- |
| Launch pending, scheduled retry, active turn or primary session starting or running | Block a second launch and show the authorized destination |
| Open task_created run with live output awaiting a decision | Offer to resume that work |
| Terminal run, no active execution, REVIEW task with WAITING_FOR_INPUT or IDLE session | Offer a new confirmation |
| Archived, cancelled or deleted output | Apply existing observed run semantics in store.go |
| Admission missing or uncertain | Refresh or inspect history without automatic submission |

A terminal result cannot mask a different running operation. A nonterminal card alone cannot establish activity. Preserve the transaction that compares and increments trigger_revision during run insertion. On a race or uncertain response refresh the binding, preserve the fixed label and require renewed confirmation before any new attempt. Do not relax the automation concurrency cap, change history or infer deployment success. No new schema or live binding edits.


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
- [Fixed manual buttons](../../../plans/column-action-buttons/plan.md)
- [Link existing automation](../../../plans/link-existing-automation/plan.md)
