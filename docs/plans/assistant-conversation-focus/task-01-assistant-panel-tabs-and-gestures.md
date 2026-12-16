---
id: "01-assistant-panel-tabs-and-gestures"
title: "Replace horizontal Assistant tabs with collapsible left history sidebar, Escape, persisted width, and phone drawer"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
  - REQ-UI-ASSISTANT-TIMELINE-002
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-002.7
  - AC-TASKS-COMMAND-CENTER-002.11
  - AC-TASKS-COMMAND-CENTER-002.12
  - AC-TASKS-COMMAND-CENTER-004.12
  - AC-TASKS-COMMAND-CENTER-005.5
  - AC-UI-ASSISTANT-TIMELINE-002.3
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
  - ../../specs/ui/system-design/assistant-timeline.md
---

# Task 01: Replace horizontal Assistant tabs with collapsible left history sidebar, Escape, persisted width, and phone drawer

## Summary

Replace the top horizontal Quick Chat tab strip with a traditional collapsible
left conversation history sidebar (`QuickChatHistorySidebar`, inline when
wide/fullscreen and overlay when narrow) plus a compact active-conversation
header (`QuickChatHeader`) and a phone inset bottom `Drawer`
(`QuickChatHistoryDrawer`). Sort conversations by recent activity (removing
horizontal drag-reordering), separate explicit destructive `Delete` from casual
clicks, protect active setup drafts on `+` and mode switches, close the panel
on a single `Escape`, persist dragged desktop width, and add an explicit phone
sheet top drag handle.

## In scope

- **Retire top horizontal tab strip & `@dnd-kit` tab sort**: remove the
  horizontal `QuickChatTabStrip` layout and drag-and-drop tab reordering
  (`DndContext` / `SortableContext` / `tabOrderSyncError` banner). Replace with:
  - `QuickChatHeader`: single compact bar showing `[Sidebar / History toggle]`,
    active conversation title (truncated with full tooltip/accessible name),
    `[+ New chat]`, `[Expand/Restore]`, and `[Close]`.
  - `QuickChatHistorySidebar` (~220px): `[+ New chat]` button at top, active
    unsent setup draft row (if present, with explicit discard `x`), and
    persisted workspace conversations sorted by recency descending
    (`max(lastSettledAtBySession[id], taskSessions.items[id]?.updated_at,
    taskSessions.items[id]?.started_at)` with deterministic tie-breaker).
    Auto-scrolls the active row vertically into view when selection changes.
  - Responsive desktop sidebar behavior: when Assistant panel width >= 760px or
    `expanded` (fullscreen), expand inline beside the conversation by default
    (collapsible via header toggle); in narrow split mode (`<760px`), collapse
    by default and open as an in-panel left overlay with backdrop so chat prose
    is never squeezed (selecting a chat, clicking backdrop, or pressing
    `Escape` closes the overlay).
- **Safe row actions & lossless setup drafts**:
  - Persisted rows never show an unlabeled `x` close button; expose `Rename`
    and destructive `Delete` (trash icon, opening existing
    `QuickChatDeleteDialog`) inside the row's `...` menu (and desktop
    right-click `ContextMenu`), plus double-click inline rename on desktop.
  - Clicking `+` when already on a setup draft focuses the existing setup
    composer without discarding the draft or deleting uploaded attachments;
    switching between ordinary and configuration chat preserves draft text and
    attachments.
- **Single-press `Escape` & persisted desktop width**:
  - In `QuickChatPanelFrame`, let inner layers (narrow history overlay,
    dialogs, popovers, inline rename, clarification guard) claim `Escape`
    first; once unclaimed, call `onClose()` directly in one keypress (clearing
    `expanded`) and restore focus.
  - Persist dragged desktop chat panel width through `useAssistantPanelWidth`
    instead of resetting on `show("chat")`, falling back to half usable content
    width when unset and clamping to `[320, viewport - 280]`.
- **Phone sheet drag handle & bottom history drawer**:
  - Render an explicit top drag handle (`QuickChatSheetHandle`, `>=44px` hit
    area) above `QuickChatHeader` on phone sheets for vertical expand/restore.
  - Tapping the header History button on phones (`<768px`) opens
    `QuickChatHistoryDrawer` (inset bottom `Drawer` with fixed header,
    `[+ New chat]`, recency-sorted rows, internal vertical scroll, `pb-safe`,
    and `>=44px` touch targets across `<768px` and `pointer-coarse`).

## Out of scope

Task Thread `Conversation | Details`, `ConversationHolds`, `ChangeReceipts`,
`ChatStatusBar`, `ChatInputToolbar`, `MessageActions`, warm-paper CSS
re-theming, and Today dashboard changes (handled in Tasks 02 and 03 or
deferred).

## Acceptance

1. Desktop wide/fullscreen Assistant displays the collapsible left
   `QuickChatHistorySidebar` inline by default (recency-sorted, no horizontal
   tab strip or drag-reordering), narrow split collapses it to an on-demand
   in-panel overlay, persisted rows expose destructive `Delete` only via their
   menu (opening `QuickChatDeleteDialog`), and `+` or chat/config switches
   preserve active setup drafts and attachments.
2. Pressing `Escape` inside an expanded (fullscreen) Assistant with no active
   inner overlay closes the panel in one keypress and restores focus; dragging
   the desktop resize handle persists that width across close and reopen
   (clamped safely to viewport bounds).
3. On phones (`390px`) and `640-767px` / `pointer-coarse` viewports, the
   explicit top drag handle expands/restores the Assistant sheet, the header
   history trigger opens the inset bottom `QuickChatHistoryDrawer` to switch or
   start chats, and all header/drawer controls measure `>=44px` with zero
   horizontal document overflow.

## ASCII UI preview

See `UI-01` in [plan.md](plan.md#ascii-ui-preview)
(AC-TASKS-COMMAND-CENTER-002.7, AC-TASKS-COMMAND-CENTER-002.11,
AC-TASKS-COMMAND-CENTER-002.12, AC-UI-ASSISTANT-TIMELINE-002.3).

```text
Desktop Wide/Fullscreen (>=760px):
+------------------+-----------------------------------------------------+
| [+ New chat]     | [Sidebar]  Summarize open PRs    [+] [Restore] [X]  |
+------------------+-----------------------------------------------------+
| * Summarize... . | [Active conversation]                               |
|   Fix OAuth  ... |                                                     |
+------------------+-----------------------------------------------------+

Desktop Narrow Split (<760px):        Phone Sheet + History Drawer (390px):
+-------------------------------+     +----------------------------------+
| [Sidebar] Summarize [+][M][X] |     |              ======              |
+-------------------------------+     | [History] Summarize... [+][M][X] |
| [Active conversation]         |     +----------------------------------+
+-------------------------------+     ([History] opens inset bottom Drawer)
```

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test quick-chat-history quick-chat-header quick-chat-modal assistant-panel-host use-quick-chat-close-actions)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/chat/(quick-chat|mobile-quick-chat-tabs|mobile-quick-chat-entry).spec.ts')
```

## Files likely touched

- `apps/web/components/quick-chat/quick-chat-header.tsx` (new)
- `apps/web/components/quick-chat/quick-chat-history-sidebar.tsx` (new)
- `apps/web/components/quick-chat/quick-chat-history-drawer.tsx` (new)
- `apps/web/components/quick-chat/quick-chat-history-row.tsx` (new / replaces `quick-chat-tab-item.tsx`)
- `apps/web/components/quick-chat/quick-chat-tab-strip.tsx` (retire or slim into header/sidebar wrapper)
- `apps/web/components/quick-chat/quick-chat-modal.tsx`
- `apps/web/components/quick-chat/use-quick-chat-modal.ts`
- `apps/web/components/quick-chat/use-quick-chat-close-actions.ts`
- `apps/web/components/assistant/assistant-panel-host.tsx`
- `apps/web/components/assistant/use-assistant-panel-width.ts`
- `apps/web/components/right-side-panel.tsx`
- `apps/web/src/locales/*/chat.json`
- `apps/web/components/quick-chat/quick-chat-modal.test.tsx`
- `apps/web/components/assistant/assistant-panel-host.test.tsx`
- `apps/web/e2e/tests/chat/quick-chat.spec.ts`
- `apps/web/e2e/tests/chat/mobile-quick-chat-tabs.spec.ts`

## Dependencies

None.

## Risks

- Existing Quick Chat unit and Playwright tests that rely on `quick-chat-tab`,
  horizontal tab reordering, or clicking tab `x` buttons must be migrated to
  the left history sidebar / phone bottom drawer and row `...` -> `Delete`.
- Panel width transitions across the 760px inline/overlay threshold must not
  unmount the active conversation or discard unsent drafts.

## Parallelism

`sequential`

## Inputs

- `docs/specs/tasks/requirements/ai-native-command-center.md` (`REQ-TASKS-COMMAND-CENTER-002`, `004`)
- `docs/specs/tasks/system-design/ai-native-command-center.md` (`Assistant panel`, `Phone composition`)
- `docs/specs/tasks/requirements/quick-chat-expiration-policy.md` (`REQ-TASKS-QUICK-CHAT-EXPIRATION-003`)
- `docs/specs/tasks/requirements/quick-chat-opening-composer.md` (`REQ-TASKS-QUICK-CHAT-COMPOSER-001`)

## Results

Implemented `QuickChatHistorySidebar`, `QuickChatHistoryRow`, `QuickChatHistoryDrawer`, `QuickChatHeader`, and `quick-chat-history-order.ts`; updated `QuickChatModal`, `useQuickChatModal`, `useQuickChatCloseActions`, `AssistantPanelHost`, `useAssistantPanelWidth`, and `apps/web/e2e/tests/chat/mobile-quick-chat-tabs.spec.ts` + `quick-chat-helpers.ts`.

Verified:
- Targeted unit tests: `pnpm exec vitest run components/quick-chat/ components/assistant/` (all passed; included in 262-file / 2,716-test run with 0 failures).
- Static checks: `pnpm --dir apps/web run i18n:check` (pass), `pnpm --dir apps/web run lint` (0 warnings, 0 errors across 9,520 files), `NODE_OPTIONS="--max-old-space-size=8192" pnpm --dir apps/web exec tsc --noEmit` (0 errors), `pnpm --dir apps/web run build` (built in 15.6s).
- Playwright E2E blocker: host `git 2.25.1` (Ubuntu 20.04, no Docker daemon) rejects `git init --bare -b main` in `e2e/fixtures/test-base.ts:280` (requires `git >= 2.28` or CI Docker runner). Run `pnpm --dir apps/web run e2e:run -- --project=chromium --project=mobile-chrome tests/chat/mobile-quick-chat-tabs.spec.ts tests/chat/quick-chat.spec.ts` in CI or a `git >= 2.28` environment.
