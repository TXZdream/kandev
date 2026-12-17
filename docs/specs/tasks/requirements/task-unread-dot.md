---
status: active
system: tasks
created: 2026-10-03
owners:
  - kandev
---

# Task unread dot requirements

## Overview

A dot identifies a completed AI reply waiting to be read across Tasks, the
sidebar, Today and Board. The setting defaults on and retains its visual delay.
The [session read cursor](../../office/requirements/unread-divider.md) and the
separate New divider keep their existing behavior.

## Terminology

- **Unread message:** A user-visible final AI reply from a successfully completed
  turn beyond the session read cursor, or such a reply in a session without a cursor.
- **Displayed session:** The visible, loaded transcript the user is reading in
  a task panel, sheet, board preview or full page.
- **Open task:** The task containing that displayed session.
- **Unread dot:** One marker for any unread reply belonging to the task.

## Requirements

### REQ-TASKS-TASK-UNREAD-DOT-001: Task unread dot

**Intent:** Help users return when an answer is ready.

**User story:** As a user running several tasks, I want only finished answers to
raise a dot so that I can leave agents working uninterrupted.

#### Acceptance criteria

- **AC-TASKS-TASK-UNREAD-DOT-001.1:** When the task update indicator is enabled, a task has a session with an unread message, and the task is not the open task, the system shall show an unread dot on that task's row, whether or not the New divider is enabled.
- **AC-TASKS-TASK-UNREAD-DOT-001.2:** When a session has no read cursor and contains a qualifying message not written by the user, the system shall count the session as unread. The New divider shall keep its first-visit rule and shall not appear on that session's first visit.
- **AC-TASKS-TASK-UNREAD-DOT-001.3:** The dot defaults on. Disabling it leaves live state, decision and failure icons intact.
- **AC-TASKS-TASK-UNREAD-DOT-001.4:** When the task update indicator is enabled again, the system shall show the dot on tasks that still have unread messages, and while it is enabled the displayed session shall advance its read cursor even when the New divider is disabled.
- **AC-TASKS-TASK-UNREAD-DOT-001.5:** When a qualifying reply arrives in the open task's displayed session, the system shall not show an unread dot on that task's row. When the user opens a task whose row shows the dot, the system shall keep the dot for the configured hide delay (default 2 seconds, 0 to 60 seconds, 0 hides it immediately) and then hide the message signal unless criterion .17 applies; opening another task ends the delay early.
- **AC-TASKS-TASK-UNREAD-DOT-001.6:** When the displayed transcript has shown every message the client has loaded for a session, the system shall record the session as read through its newest loaded message, including messages the transcript does not render but excluding action-footer notices, which never count as unread and can be deleted, so that reading a session to its end always clears that session's message contribution to the dot.
- **AC-TASKS-TASK-UNREAD-DOT-001.7:** An unread reply in a background session shall light the dot without reloading once both the final reply and successful completion are known.
- **AC-TASKS-TASK-UNREAD-DOT-001.8:** When the page reloads, the browser reconnects, or another browser window loads the task list, the dot shall reflect the persisted read cursors and the stored messages, including tasks that were unread before a backend upgrade or restart.
- **AC-TASKS-TASK-UNREAD-DOT-001.9:** When a task has several sessions, the dot shall show while any of them has an unread message and shall clear only when all of them have caught up.
- **AC-TASKS-TASK-UNREAD-DOT-001.10:** Setup script output, subagent child messages, the "New session started" and "Session resumed" status notices, recovery action cards, action-footer notices (such as git-failure, stall, and retry notices that carry action buttons), permission requests, clarification requests, and message types the transcript hides shall not by themselves make a task unread.
- **AC-TASKS-TASK-UNREAD-DOT-001.11:** After a session is deleted and an authoritative unread-state refresh succeeds, it shall stop contributing to its task's dot. If the refresh fails at deletion, the system shall preserve the last-known unread state until a later successful refresh, which shall exclude the deleted session.
- **AC-TASKS-TASK-UNREAD-DOT-001.12:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.11; session tabs no longer exist, so no session can be hidden.
- **AC-TASKS-TASK-UNREAD-DOT-001.13:** Expose a localized accessible name indicating an unread AI reply.
- **AC-TASKS-TASK-UNREAD-DOT-001.14:** The desktop task list shall show the dot using its existing row layout.
- **AC-TASKS-TASK-UNREAD-DOT-001.15:** The mobile task switcher shall show the dot using its existing row layout and touch target.
- **AC-TASKS-TASK-UNREAD-DOT-001.16:** Showing or hiding the dot shall not change the row's height.
- **AC-TASKS-TASK-UNREAD-DOT-001.17:** While the open task has an unread message in a session other than its displayed session, the system shall keep the dot on that task's row after the hide delay.
- **AC-TASKS-TASK-UNREAD-DOT-001.18:** When the user writes a message in a session, that message shall not by itself make the session unread, whether or not the session has a read cursor.
- **AC-TASKS-TASK-UNREAD-DOT-001.19:** The hide delay control shall be available only while the task update indicator is enabled, and its description shall state that the delay changes only how long the dot stays visible, not when messages are marked read.

- **AC-TASKS-TASK-UNREAD-DOT-001.20:** Use the same rule in Tasks, sidebar, Today, Board and their mobile equivalents. Task edits, workflow changes, state transitions, startup, thinking, tools, progress and streamed fragments shall never raise a dot.
- **AC-TASKS-TASK-UNREAD-DOT-001.21:** A failed, canceled, interrupted, abandoned, empty or tool-only turn shall add no dot, even after partial text. Only a successful retry with a final reply can add one. Preserve earlier unread replies across later turns.
- **AC-TASKS-TASK-UNREAD-DOT-001.22:** A visible loaded transcript suppresses its own new reminder. A hidden tab, Details, list preview, failed load or inactive sibling does not acknowledge it. Only reading through the reply clears its contribution. Duplicate and reordered events shall converge after reconnect.
- **AC-TASKS-TASK-UNREAD-DOT-001.23:** Waiting for input and failures keep their independent icons until resolved or dismissed. Neither condition creates an unread reply. Ignore obsolete browser status markers after upgrade.

## Out of scope

- Unread counts or per-message badges. The dot has no count.
- Changing session-global message cursors or adding a new notification channel.
- Dots on session tabs, the command palette, browser tab titles, favicons, sounds, or operating-system notifications.
- Any change to the divider's own placement, the divider's first-visit rule, or the cursor's monotonic write rule.
- Any change to how permission and clarification requests reach the user. They keep using the existing needs-attention affordance.
- Coupling the dot to the New divider setting. Each has its own setting.
- Suppressing dots for tasks that were never opened before the setting was enabled. Enabling the dot marks every listed task whose sessions hold unread completed replies, and viewing the relevant transcript clears its contribution.
