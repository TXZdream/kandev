---
created: 2026-12-16
status: done
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
legacy_specs: []
---

# Implementation plan for conversations on Today

## Overview

This follow-up replaces the Home composition in UI-01 through UI-02M of
the [original delivery](../ai-native-command-center/plan.md). Its completed
results describe the earlier release. The [requirements](../../specs/tasks/requirements/ai-native-command-center.md)
and [design](../../specs/tasks/system-design/ai-native-command-center.md)
own the revised behavior.

## Scope

### In scope

One workspace chat on Today, its compact task activity, mobile parity,
task navigation and continuity with the assistant on other routes.

### Out of scope

Agent authority, worktree and session ownership, server APIs, database
migrations, task execution, the standalone Inbox and deployment.

## Technical approach

First make the assistant destination explicit. Then replace the launcher
with the shared conversation and compose activity around it. Ship together
so no intermediate version has two active message inputs.

| Entry | Existing contract | Destination and fallback |
| --- | --- | --- |
| Today | Workspace quick chat, existing creation and WS session | Inline setup or selected session. Prompt for missing agent choices here. |
| Board and other routes | Same workspace selection and subscription | Explicitly opened panel or phone sheet. Restore draft on return. |
| Task card | Task ID and task session | Open Task Thread. Keep workspace chat separate. |
| Configuration and coordinator | Typed sessions with existing permissions | Keep explicit selection, recovery and mutual exclusion. Never silently send a Home draft to a different kind. |

## ASCII UI preview

### UI-01: Today at /, current desktop after Send

```text
| Today activity       | Assistant setup  |
|                      | [copied draft]   |
| [empty input] [Send] |           [Send] |
```

### UI-02: Today at /, desktop with an active conversation

```text
| Today | Today                  [History] [Chats] [+ New] |
| Board | [v Needs you 1] [> Done 3] [> Running 2]         |
| Tasks |   Allow deployment?           [Cancel] [Confirm] |
|       | You: Improve sign-in                             |
|       | Assistant: Started work.                         |
|       | [Sign-in task     Running            Open task >]|
| Setup | [Follow up...                             Send] |
```

### UI-03: Today at /, phone during a reply

```text
| [Menu] Today    [Chats] [+] [...] |
| [> Needs you 1] [> Done 3]        |
| [> Running 2]                     |
| You: Improve sign-in              |
| Assistant: Checking the flow...   |
| [Sign-in task        Open task >] |
| [Follow up...             Send]   |
```

### UI-04: Empty workspace and recovery, both sizes

```text
| What would you like to do?      |
| [Connect a repository]          |
| [Set up a workflow]             |
| [Explore an idea]               |
| [Describe your goal      Send]  |

| Activity unavailable    [Retry] |
| Select an agent        [Choose] |
| [Retained draft          Send]  |
```

UI-01 records the current two submissions in `sendFromToday`. UI-02 to
UI-04 require a single main conversation, task disclosures above messages
and one fixed bottom composer. Keep the header fixed. The body scrolls as
one region, including expanded rows. On phones wrap count controls, put
history and settings in overflow, use drawers for choices and clear the
keyboard and safe area. Keep touch targets at least 44px. Counts, copy and
sample decisions are illustrative. Disable blank or pending first sends.

## Tests

IDs below use the AC-TASKS-COMMAND-CENTER prefix. Extend the nearest cases.
Proposed case names describe the intended evidence.

| Criteria | File under apps/web | Case |
| --- | --- | --- |
| 002.1-3, 002.9 | lib/today-inbox/group-today-tasks.test.ts and merge-needs-you.test.ts | Keep existing grouping, deduplication and time-window tests. |
| 002.6-7, 002.10 | components/quick-chat/quick-chat-setup.test.tsx | Submit one starter once and retain a rejected draft. |
| 002.7, 002.11, 004.3, 004.6 | components/quick-chat/quick-chat-session-view.test.tsx | Preserve a pending opening across destination changes without replay. |

## E2E tests

Use Chromium and mobile Chrome for each flow, plus auth for identity checks.

| Criteria | Preview and file under apps/web/e2e/tests | Evidence |
| --- | --- | --- |
| 002.1-3, 002.9, 005.2-7 | UI-02/03, today/decision-flow.spec.ts and today/mobile-today-inbox.spec.ts | Expand each group, answer, check counts, older results, theme, reduced motion, keyboard and overflow. |
| 002.4-8, 002.10-11 | UI-01 to UI-04, today/today-inbox.spec.ts and today/goal-task.spec.ts | One send, follow-up, missing choice, retry, card, Board, return and workspace isolation. |
| 001.1, 001.3-4, 001.6 | UI-02/03, auth/assistant-actor.spec.ts, today/settings-parity.spec.ts and today/plugin-approval.spec.ts | Actor scope, receipts, Undo and held actions in both destinations. |
| 004.3, 004.6 | UI-02/03, tests under in-place-config and system-setup | Preserve drafts across overlays and System Setup. |

## Work orders

- [x] [Task 01: Keep the workspace conversation on Today](task-01-inline-conversation.md)

## Verification results

Implemented on 2026-12-16. Home mounts the shared conversation inline
and keeps the existing chat tabs. Phone history and settings remain
direct icon buttons because both fit alongside the menu at phone width.
The shared panel host needs no route logic. Home opts out of its slot.

The targeted web suite passed 385 tests. Type checking, lint, locale
validation, the E2E build, specification checks and public docs passed.
The desktop and phone cases in `today/home-conversation.spec.ts` verified
one creation request, a follow-up in the same session, draft recovery and
an explicit new chat. The desktop case also verified the Board panel.
The starter case in `today/today-inbox.spec.ts` passed with the launcher
shortcut and a round trip to Board. The host run passed 133 tests on freshly
built binaries with `--no-build`, including GitLab MR creation. The four
System Setup tests passed separately after updating the draft selector to
target the inline editor. All 11 mobile menu cases passed, including draft
retention on Home and the separate task assistant dialog. The 12 previously
failing CI cases also passed.

## Risks

Changing portal targets can remount the editor and resend an opening.
An activity refresh can steal focus or displace the reading position.
Scope selection to the signed-in workspace and verify delayed responses
while navigating. Existing tests that send twice need a single-send oracle.

## Open questions

None. The initial disclosure state and off-Home panel default are reversible
presentation choices.
