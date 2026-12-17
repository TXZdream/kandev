---
created: 2026-12-17
status: done
requirements:
  - REQ-UI-QUICK-TERMINAL-003
  - REQ-UI-QUICK-CHAT-IDLE-DOT-001
  - REQ-UI-TASK-NAVIGATION-002
  - REQ-UI-TASK-NAVIGATION-001
  - REQ-TASKS-TASK-UNREAD-DOT-001
system_design:
  - ../../specs/ui/system-design/quick-chat-selection.md
  - ../../specs/ui/system-design/task-navigation.md
  - ../../specs/tasks/system-design/task-unread-dot.md
legacy_specs: []
---

# Assistant selection and task updates

## Overview and scope

Open the most relevant ordinary Assistant conversation, keep task sources visible
and identify unviewed changes. Task conversations stay separate from Assistant history.
Direct links, execution policy, Office editing and production deployment are outside scope.

## Work orders

- [x] [Task 01. Open the conversation needing attention](task-01-assistant-selection.md) (done)
- [x] [Task 02. Open task conversations beside the source](task-02-task-panel.md) (done)
- [x] [Task 03. Mark new replies and changed task states](task-03-task-updates.md) (done)

Orders 01 and 02 are independent. Deliver 03 after 02 exposes the visible panel identity.
Use one primary session and run browser suites sequentially.

## Technical approach

1. Route immediate and deferred launches through the same selector. Reuse session
   pending actions, working state, unread evidence and history timestamps. Consume
   only the foreground result after display.
2. Reuse the shell panel, board preview capabilities and TaskThread. Preserve
   canonical links, a single active composer and one Back step to the source.
3. Merge existing unread session IDs with browser-local observed status transitions.
   Replace the former message-only switch with a default-on update switch. Preserve
   the visual delay and independent decision and failure lifecycle.

## ASCII UI preview

Structure and interaction are normative. English labels, examples and spacing are illustrative.
Use current design tokens, i18next and existing mobile patterns. Compare rendered views
to the corresponding sketch and record differences during implementation.

### UI-01. Opening Assistant on desktop and phone

```text
Desktop panel                    Phone sheet
History       | Assistant        ----------- handle ----------
> Build   [?] | Build       [x]  [History] Build   [Expand] [x]
  Tests   [~] | Approve job?     Approve job?
  Notes   [*] | [Allow] [Deny]   [Allow] [Deny]
  Old chat    | [Reply] [Send]   [Reply] [Send]

No activity: New chat | [Draft or empty composer] [Send]
```

Before, a remembered idle conversation could open first. Here Build needs a decision
even if Tests started later. History remains chronological, with the selected result
revealed when history opens. Phone history uses the existing drawer. The transcript
scrolls between fixed title and composer. Only the active result becomes seen.

Coverage: AC-UI-QUICK-TERMINAL-003.1 through .7, AC-UI-QUICK-CHAT-IDLE-DOT-001.6 through .8. See the work order for exact cases.

### UI-02. Selecting a task from Tasks, sidebar, Today or board

```text
Desktop: before /t/id took the full view
After
Tasks [Search] [Filter]  | Build       [Expand] [x]
> Build                  | [Conversation] Details
  Tests                  | Reply and decisions
  Deploy                 | [Message]        [Send]

Phone
Tasks [Filter]
> Build
---------- handle ----------
Build           [Expand] [x]
[Conversation] Details
Reply and decisions
[Message]             [Send]
```

Keep the source mounted and independently scrollable. The task pane owns one scroll area,
a fixed header and a reachable composer. A narrow desktop uses the right edge. Phone opens
part-height, allows drag or expansion and respects the keyboard. Loading, retry or unavailable
content replaces the task body only. Disable send until identity matches.

Coverage: AC-UI-TASK-NAVIGATION-002.1 through .6, AC-UI-TASK-NAVIGATION-001.2 through .4. See the work order for exact cases.

### UI-03. Task rows before and after reading, desktop and phone

```text
Before viewing                 After viewing Build
* Build       [?] Needs input    Build       [?] Needs input
* Tests       [!] Failed       * Tests       [!] Failed
* Deploy          Done         * Deploy          Done
  Docs            Idle           Docs            Idle
```

Use one fixed-size update dot (*) by the title. [?] and [!] represent independent
action and failure icons. Reading clears only viewed evidence after the display delay.
Keep a single touch row and truncate the title before dropping indicators.
Use localized names for updates, unread replies or both. The board uses the same
leading group inside its card. No extra phone column.

Coverage: AC-TASKS-TASK-UNREAD-DOT-001.1 through .23. See the work order for exact cases.

## Tests and E2E tests

| Order | Focused checks | Chromium and mobile Chrome |
| --- | --- | --- |
| 01 | Selection priority, hydration, identity and marker consumption | Quick Chat idle dot and opening composer |
| 02 | Host ownership and list activation | Task panel from four sources, board preview compatibility and Today decisions |
| 03 | Settings persistence, transition and read visibility | Task unread dot in all origins, sibling sessions, delayed clearing |

Each order lists files, exact commands and criteria. Run the document catalog and specification lint
after changing contracts. Record test counts and unresolved visual differences per order.

## Risks and results

A panel opening is insufficient proof of reading. State transitions between identical
disconnected snapshots cannot be reconstructed locally. Browser status history is bounded
and independent from session-global message cursors. The initial focused run passed 89 frontend tests. Backend preference and unread tests passed. See each work order for browser coverage. The full repository suite and physical-device testing were outside this run.
