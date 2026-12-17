---
status: draft
system: ui
created: 2026-08-16
updated: 2026-12-17
owners:
  - kandev
---
# Quick Chat Activity Indicators Requirements

## Overview

Quick Chat agents continue to work after the user closes the dialog. Users need
to see which tab is active and whether background work is complete.

## Requirements

### REQ-UI-QUICK-CHAT-IDLE-DOT-001: Quick Chat Activity Indicators

**Intent:** Show live work and unseen completions for Quick Chat sessions without
adding a second notification ledger or changing the backend event contract.

#### Acceptance criteria

- **AC-UI-QUICK-CHAT-IDLE-DOT-001.1:** Each server-backed Quick Chat conversation tab shows the shared grid spinner while its agent has live work, including session startup, a running session, reported background activity, and environment preparation.
- **AC-UI-QUICK-CHAT-IDLE-DOT-001.2:** Setup tabs and Quick Terminal tabs do not show the Quick Chat grid spinner.
- **AC-UI-QUICK-CHAT-IDLE-DOT-001.3:** While the Assistant is closed, its entry bubble shall indicate only an unseen completed AI reply in this workspace. Running alone shows no reminder.
- **AC-UI-QUICK-CHAT-IDLE-DOT-001.4:** An unseen reply remains marked when other work starts. Keep the live spinner inside the conversation list and the existing launch priority.
- **AC-UI-QUICK-CHAT-IDLE-DOT-001.5:** The bubble appears on the collapsed sidebar item, expanded sidebar shortcut, tablet header, mobile header, and mobile task-switcher entry.
- **AC-UI-QUICK-CHAT-IDLE-DOT-001.6:** Opening hides the entry bubble. Only displaying a conversation in the foreground clears its marker. Other conversations retain theirs on close.
- **AC-UI-QUICK-CHAT-IDLE-DOT-001.7:** Activity and completion markers are scoped to the active workspace. A tab removal or backing-task deletion removes that session's marker.
- **AC-UI-QUICK-CHAT-IDLE-DOT-001.8:** Apply the task final-reply rule. Failed, interrupted, canceled, abandoned, empty and tool-only turns add no marker. An unseen reply in a sibling conversation survives reading the active one.
- **AC-UI-QUICK-CHAT-IDLE-DOT-001.9:** Expose the unread result through the localized button label. The bubble is decorative.

## State machine

Use the [task reply contract](../../tasks/requirements/task-unread-dot.md).
A closed entry has a finished marker when any eligible result remains unseen.
An open entry hides it. Its history shows which conversation has the answer.
Reading that conversation clears only its contribution. Starting a new turn
or receiving a duplicate completion cannot create a reminder. Restore from
verified reply evidence after reconnect.

## Scenarios

- A waiting decision remains first on generic open even when another chat has an answer.
- A running conversation remains eligible for launch without a notification.
- An unseen answer in another workspace never lights the current entry.

## Out of scope

- No backend, database, or WebSocket contract changes.
- No persisted notification history.
- No new sound, toast, operating-system notification, or command-palette
  indicator.
- No activity bubble for Quick Terminal tabs or the config-chat floating panel.
- No change to Quick Chat session creation, tab sync, or dialog behavior.
