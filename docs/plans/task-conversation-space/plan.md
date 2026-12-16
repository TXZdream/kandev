---
created: 2026-12-16
status: draft
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-003
  - REQ-TASKS-COMMAND-CENTER-004
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
legacy_specs: []
---

# Task conversation space

## Overview

The task header currently stacks the outcome, summary and stage rail.
The pinned area below it can consume another 30 percent of the viewport.
The shared receipt list also grows above the Assistant composer. Follow the
[requirements](../../specs/tasks/requirements/ai-native-command-center.md)
and [design](../../specs/tasks/system-design/ai-native-command-center.md)
to return that space to conversation.

## Scope

Separate task context from the transcript and collapse recent changes in
both conversation surfaces. Preserve the current task, permissions, session
lifecycle, history, undo semantics and external code review destinations.

## Technical approach

Keep TaskThread mounted. Extract existing detail controls and retain the
shared session and decision owners. Render a single disclosure in
ChangeReceipts, keyed by session. Use existing localized controls and
add any new labels to all catalogs. No new route or stored preference.

## ASCII UI preview

UI-01. Desktop task (003.1-2, 004.9). Switch in place within one compact
bar. Only the selected view occupies the body.

```text
[<] Task title                [Conversation* | Details] [Session] [...]
[Open decision if present                         Confirm | Cancel]
[> Recent changes (3)]
[Messages and verification cards                                  ]
[Draft                                                       Send]

[<] Task title                [Conversation | Details*] [Session] [...]
[Open decision if present                         Confirm | Cancel]
[Outcome and summary] [Description]
[Workflow stages and controls]
[Project, repository, branch, PR/MR links when available]
```

UI-02. Phone and shared Assistant receipts (001.3-5, 003.1). Use a
compact title and one view switch on phones. Offer secondary actions
through the existing menu. Keep touch controls at least 44px.

```text
[<] Title... [Details] [...]
[> Recent changes (3)]
[Conversation]
[Draft             Send]

[v Recent changes (3)]
[Updated task       Undo]
[Added stage      Undone]
[Moved stage        Undo]
[Conflict explanation]
```

Labels and spacing are illustrative. On phones Details fills the same
body and offers Conversation to return. A closed disclosure occupies
one row even after updates. No receipts take no space. Keep confirmations
outside the disclosure and visible on both views. Preserve keyboard focus,
safe areas and both themes. Long values wrap inside the expanded region.

## Tests

Exercise switching and undo feedback in existing Task Thread and
Assistant fixtures. Assert the transcript gains viewport space and the
same composer survives toggles with unsent text and attachments.

## E2E tests

Extend task-thread/task-thread.spec.ts for UI-01 and today/goal-task.spec.ts
for UI-02. Update consumers of visible stage and receipt locators to open
the appropriate control first. Check mobile, keyboard and desktop paths.

## Work orders

- [ ] [Task 01](task-01-focus-conversation.md)

## Risks

Unmounting the transcript can reset selection and draft state. A hidden
receipt list must never hide a pending approval or swallow an undo error.

## Verification results

A standalone prototype passed view switching, draft retention, simulated
undo and overflow checks at 320, 390 and 1220 pixels. Application changes
remain pending. The Today source-status repair is tracked separately.
