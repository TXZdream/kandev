---
created: 2026-12-17
status: done
requirements:
  - REQ-TASKS-TASK-UNREAD-DOT-001
  - REQ-UI-QUICK-CHAT-IDLE-DOT-001
system_design:
  - ../../specs/tasks/system-design/task-unread-dot.md
  - ../../specs/ui/system-design/quick-chat-selection.md
legacy_specs: []
---

# Completed reply indicators

## Overview and scope

Replace the deployed status and message triggers from [the previous delivery](../assistant-and-task-updates/plan.md)
with one completed-reply rule. Tasks owns eligibility across live and restored data.
UI owns the Assistant entry, history and launch behavior. Preserve direct links,
panel behavior, settings, cursor semantics and pending or failure affordances.
Exclude sounds, OS notifications, transcript filtering and deployment.

## Technical approach

1. Verify durable success and final answer identity in the existing turn write path.
2. Reconcile the unread projection on either write and on reload. Use that result
   for all four task origins and Assistant. Remove local status tracking.
3. Update localized settings and public docs. Keep the running spinner separate
   from reminders and preserve pending, running, unread, then new launch order.

## ASCII UI preview

### UI-01. Reply indicators

```text
Desktop list    | Right panel       Phone task switcher
  Build   Run   | Build             Build   Run
* Report  Done  | Streaming...      Report  Done  *
? Review  Input |                   Review  Input ?
! Deploy  Error |                   Deploy  Error !
```

Only * means an unread final answer. Reading Report removes its dot.
Input and error icons keep their own lifetimes. On phones the conversation
opens in the existing sheet. Preserve row height and touch targets.
Localize the accessible name. A hidden or loading transcript consumes nothing.
Covers AC-TASKS-TASK-UNREAD-DOT-001.13 through .17 and .20 through .23,
and AC-UI-QUICK-CHAT-IDLE-DOT-001.3 through .9.

## Work orders

- [x] [01. Gate reminders on a completed reply](task-01-reply-gate.md) (done)

## Tests and E2E tests

Run the [targeted checks](task-01-reply-gate.md#verification) sequentially.
Prove the negative cases during a delayed turn before asserting the positive
completion. Verify sibling sessions and visible versus hidden transcripts.

## Verification results

Implemented a turn-scoped final reply ID, shared projection and foreground read tracking.
The targeted Go suites, 76 web tests, localization checks, and all 15 distinct
browser scenarios passed across focused runs and retries. The phone picker
stays mounted during deletion so a remaining session can receive focus.
The browser checks used the host runner with a rebuilt backend and web bundle.
A separate, unused send-now fixture rebuild was stopped under memory pressure.
No full-suite, physical-device or live PostgreSQL run was performed.

## Risks

Turns without reliable final answer evidence cannot safely raise a reminder.
Verify the Assistant receives projected results outside ordinary task lists.
