---
status: active
system: ui
created: 2026-09-21
owners:
  - kandev
---

# Task navigation requirements

## Overview

First-party task links open the task thread in context or as a dedicated page. UI owns this
reusable navigation interaction across features. Tasks retain identity,
relationships, authorization, and lifecycle ownership.

## Requirements

### REQ-UI-TASK-NAVIGATION-001: Consistent task navigation

**Intent:** Users follow task links without restarting the loaded application.

#### Acceptance criteria

- **AC-UI-TASK-NAVIGATION-001.1:** An ordinary click, keyboard activation, or touch on a first-party task-workbench link shall open the selected task without loading a new browser document.
- **AC-UI-TASK-NAVIGATION-001.2:** Newly generated workbench URLs shall use `/t/:taskId`, preserve requested session, layout, and other supported query context, and encode each value once. Existing `/tasks/:id` deep links shall remain usable.
- **AC-UI-TASK-NAVIGATION-001.3:** Task links shall preserve browser copy-link, modified-click, middle-click, and explicit new-tab behavior.
- **AC-UI-TASK-NAVIGATION-001.4:** Task navigation shall respect existing unsaved-change guards. Cancelled navigation shall keep the current task and disclosure intact. Completed same-tab dependency navigation shall dismiss its disclosure.
- **AC-UI-TASK-NAVIGATION-001.5:** Both dependency directions shall support the same destination behavior in the desktop popover and touch drawer. Touch rows shall have at least 44px hit targets; fine-pointer rows shall retain compact sizing.
- **AC-UI-TASK-NAVIGATION-001.6:** Browser Back shall return to the preceding task after an ordinary task-link navigation without a document reload.

### REQ-UI-TASK-NAVIGATION-002: Task conversations beside their source

**Intent:** Users can work through updates without losing the list they are reading.

#### Acceptance criteria

- **AC-UI-TASK-NAVIGATION-002.1:** Ordinary task activation from Tasks, the sidebar, Today or the board shall open Conversation on the right on desktop. Leave the source mounted, visible and usable. Preserve search, grouping, pagination, selection context and scroll. Highlight the current task wherever listed.
- **AC-UI-TASK-NAVIGATION-002.2:** The panel shall allow resizing, switching between Conversation and Details, replying, handling decisions, opening the full task and closing. Show formatted descriptions in Details. Selecting a different task replaces only the panel. Repeated selection shall not restart the session or lose unsent text and files.
- **AC-UI-TASK-NAVIGATION-002.3:** A task conversation and the workspace Assistant shall share the available space exclusively. Switching shall preserve their separate drafts and active runs. Closing or pressing Escape after inner controls dismiss shall restore the source and focus. Browser Back shall undo the panel open without traversing each row selection.
- **AC-UI-TASK-NAVIGATION-002.4:** Keep canonical links, copied URLs, modified clicks, new tabs and direct task loads on the dedicated task route. Nested controls, drag, selection, inline approvals and external links retain their own behavior. Keyboard activation follows ordinary activation.
- **AC-UI-TASK-NAVIGATION-002.5:** A narrow desktop shall use a right drawer leaving source context visible. Phones shall open a draggable bottom sheet with source context above it, expand for typing or on request, and restore the source on dismissal. Provide reachable close and expand controls with 44px touch targets.
- **AC-UI-TASK-NAVIGATION-002.6:** While loading or after failure, keep the source usable and never show another task's messages or send to the wrong session. Honor explicit session targets, access rules, existing session-start policy and navigation guards. Closing, switching and stale responses shall not acknowledge unseen content or replay a prompt.

## Out of scope

Task selection policy, task authorization, missing-task recovery, Office routes,
external links, plugin-authored URLs, and navigation to task listings retain
existing behavior. This contract does not change backend task APIs.

## Implementation plans

- [Task link navigation](../../../plans/task-link-navigation/plan.md)
