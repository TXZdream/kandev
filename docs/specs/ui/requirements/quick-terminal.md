---
status: active
system: ui
created: 2026-08-03
updated: 2026-12-12
owners:
  - kandev
---
# Quick Chat and Terminal Tabs Requirements

> Terminal tabs were withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12 in
> [AI-Native Command Center Requirements](../../tasks/requirements/ai-native-command-center.md).
> The conversation, launcher, ordering, and remembered-selection criteria below
> remain current for the assistant's Quick Chat tabs.

## Overview

Quick Chat and Quick Terminal are both short-lived utilities reached from the same navigation surfaces, but they currently open separate dialogs with different tab and lifecycle behavior. Users should be able to keep several host terminals beside their utility conversations, switch between them without losing work, and return to the most recent terminal without managing another window.

## Requirements

### REQ-UI-QUICK-TERMINAL-001: Quick Chat and Terminal Tabs

**Intent:** Quick Chat and Quick Terminal are both short-lived utilities reached from the same navigation surfaces, but they currently open separate dialogs with different tab and lifecycle behavior. Users should be able to keep several host terminals beside their utility conversations, switch between them without losing work, and return to the most recent terminal without managing another window.

#### Acceptance criteria

- **AC-UI-QUICK-TERMINAL-001.1:** Quick Chat is the single responsive dialog for ordinary chats and configuration chats.
- **AC-UI-QUICK-TERMINAL-001.2:** Existing conversation launchers preserve their kind-specific behavior. A generic Quick Chat launcher selects an ordinary chat. A configuration entry point selects the workspace's configuration chat. Each launcher opens its setup when no matching conversation exists. On Settings routes, the Configuration Chat floating launcher remains visible and operable while its panel is open. Another activation closes the panel.
- **AC-UI-QUICK-TERMINAL-001.3:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; Quick Terminal launchers no longer exist.
- **AC-UI-QUICK-TERMINAL-001.4:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; the tab strip offers one new-chat control instead of a creation menu.
- **AC-UI-QUICK-TERMINAL-001.5:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; **New Agent** is the only creation action and keeps the ordinary/configuration setup flow.
- **AC-UI-QUICK-TERMINAL-001.6:** Conversation tabs share one horizontal tab strip. Configuration indicators remain unchanged.
- **AC-UI-QUICK-TERMINAL-001.7:** Renameable conversation tabs expose **Rename** from a context menu on fine-pointer devices and from a visible tab action on coarse-pointer devices. The backing-task rename persistence remains unchanged. Terminal labels stay fixed.
- **AC-UI-QUICK-TERMINAL-001.8:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.9:** When Escape closes the shared dialog, the system shall return focus to the launcher without a visible focus indicator. When focus later returns through ordinary keyboard navigation, the launcher shall show its normal focus indicator.
- **AC-UI-QUICK-TERMINAL-001.10:** The user-configurable Quick Chat keyboard shortcut shall toggle the shared dialog. Activating the configured shortcut while the dialog is closed opens ordinary Quick Chat; activating it while the dialog is open closes the dialog without removing its chat sessions.
- **AC-UI-QUICK-TERMINAL-001.11:** When a connected agent passthrough terminal owns keyboard focus inside the shared dialog, with its xterm AttachAddon installed on an open terminal WebSocket, unmodified Escape shall reach the agent TUI and the dialog shall remain open. Escape from non-terminal focus targets, or while that terminal connection is unavailable, retains the existing dialog and nested-widget behavior.
- **AC-UI-QUICK-TERMINAL-001.12:** Phone and coarse-pointer users shall retain the existing visible Quick Chat close action and touch dismissal paths without depending on a hardware keyboard shortcut.

- **AC-UI-QUICK-TERMINAL-001.13:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.14:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.15:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.16:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.17:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.18:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.19:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.20:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.21:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.
- **AC-UI-QUICK-TERMINAL-001.22:** Withdrawn on 2026-12-12 by AC-TASKS-COMMAND-CENTER-004.12; terminal tabs no longer exist.

## Out of scope

- Changing pointer dismissal, tooltip behavior, or focus indicators on unrelated controls.
- Changing the Quick Chat conversation layout or unrelated mobile touch controls.
- Adding a separate preference for whether Escape closes Quick Chat. Focus ownership determines the behavior.

### REQ-UI-QUICK-TERMINAL-002: Quick Chat Tab Organization

**Intent:** Users can keep a deliberate Quick Chat tab layout and can recognize when a tab title is ready for editing.

**User story:** As a Kandev user, I want to arrange and rename Quick Chat tabs, so that the dialog remains predictable after I return to it.

#### Acceptance criteria

- **AC-UI-QUICK-TERMINAL-002.1:** A workspace keeps one stable order for persisted conversation tabs. The order survives dialog close, page reload, browser restart, and a later load by the same user on another client. Saved terminal references from earlier releases are ignored as unknown.
- **AC-UI-QUICK-TERMINAL-002.2:** Fine-pointer users can drag persisted tabs into any position. Touch users can press and hold a tab to drag it without blocking ordinary taps or horizontal tab-strip scrolling.
- **AC-UI-QUICK-TERMINAL-002.3:** Keyboard users and coarse-pointer users can move a tab without a precision drag. Coarse-pointer tab actions have a target size of at least 44 by 44 CSS pixels.
- **AC-UI-QUICK-TERMINAL-002.4:** The system ignores unknown, duplicate, and stale saved tab references. It appends new persisted tabs in a stable baseline order. Temporary setup tabs remain at the trailing edge and do not enter the saved order.
- **AC-UI-QUICK-TERMINAL-002.5:** A failed order save leaves every tab available and keeps the active tab selected. The dialog shows a user-visible save error. A later load can restore the last order that the backend accepted.
- **AC-UI-QUICK-TERMINAL-002.6:** A working-state grid spinner has at least 6 CSS pixels of horizontal space before its tab title.
- **AC-UI-QUICK-TERMINAL-002.7:** Rename mode visibly distinguishes the tab with an edit-state background and border, shows a focused bordered input with selected text, and omits inline **Save** and **Cancel** actions. Enter commits a trimmed name, Escape restores the previous name, and blur commits without a duplicate rename.
- **AC-UI-QUICK-TERMINAL-002.8:** On phone and tablet viewports, the tab strip contains its own horizontal overflow. The selected content remains the dialog scroll owner, and the feature does not cause document horizontal overflow.

### REQ-UI-QUICK-TERMINAL-003: Remembered conversation selection

**Intent:** Returning to Quick Chat restores the conversation the user was reading.
This presentation preference does not control task or agent lifecycle.

#### Acceptance criteria

- **AC-UI-QUICK-TERMINAL-003.1:** Reopening ordinary Quick Chat shall select
  the last selected ordinary conversation in that workspace, when it remains available.
  Visiting another workspace, a configuration conversation, or a terminal shall not replace that choice.
- **AC-UI-QUICK-TERMINAL-003.2:** The remembered conversation shall survive
  dialog dismissal, route navigation, page reload, and browser restart for the same user and browser.
  Configuration launchers shall retain a separate remembered configuration conversation.
- **AC-UI-QUICK-TERMINAL-003.3:** Explicit conversation opens and tab selections
  shall take precedence over restoration. Background activity, list refreshes, and title changes
  shall not replace a valid remembered choice or interrupt the visible conversation.
- **AC-UI-QUICK-TERMINAL-003.4:** When the remembered conversation is unavailable,
  reopening shall select the first available conversation of the requested kind in displayed tab order.
  Without a matching conversation, it shall open the existing setup surface.
  Restoration shall not recreate deleted conversations or select another workspace or kind.
- **AC-UI-QUICK-TERMINAL-003.5:** An incomplete or failed chat-list load shall
  not invalidate a remembered choice. Loading shall not briefly activate a different persisted conversation.
  A later response shall not override a newer user selection or another workspace's visible surface.
- **AC-UI-QUICK-TERMINAL-003.6:** Different signed-in users shall have separate
  remembered choices. Another open client shall not change the currently visible conversation.
  Without usable browser storage, close and reopen shall still preserve the in-memory choice.
- **AC-UI-QUICK-TERMINAL-003.7:** Desktop and phone launchers shall restore the
  same conversation under these rules. Existing dismissal, focus-return, and touch controls shall remain available.

#### Compatibility

The kind-specific launcher contract in `AC-UI-QUICK-TERMINAL-001.2` remains authoritative.
Quick Terminal retains its existing reuse-or-create policy. Temporary setup tabs remain usable
during the current page lifetime but do not become persisted conversation preferences.
Cross-device selection synchronization and transcript scroll-position restoration are excluded.

## System design

Remembered selection follows the [selection design](../system-design/quick-chat-selection.md).

The migrated technical source is split into [part 1](../system-design/quick-terminal.md).

Explicit shell recovery follows the [recovery design](../system-design/quick-terminal-recovery.md).

Browser continuity follows the [render lifecycle design](../system-design/quick-terminal-render-lifecycle.md).
