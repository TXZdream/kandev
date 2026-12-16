---
created: 2026-12-17
status: implemented
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-003
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
  - REQ-UI-ASSISTANT-TIMELINE-001
  - REQ-UI-ASSISTANT-TIMELINE-002
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
  - ../../specs/ui/system-design/assistant-timeline.md
legacy_specs: []
---

# Implementation Plan: Assistant & Conversation Usability Focus

## Overview

Replace the cramped top horizontal tab strip with a traditional collapsible
left conversation history sidebar, fix the Assistant panel's confusing
interaction logic, and reclaim conversation reading space across both the
Assistant panel and Task Thread. Both surfaces currently stack 10 to 13 layers
of chrome (two-row Task Thread header, uncollapsed `ChangeReceipts`, mismatched
top-vs-bottom `ConversationHolds`, 14-slot `ChatStatusBar`, 10 to 14 composer
controls, default-on sticky prompt overlay, and crowded per-message actions),
while the Assistant panel forces chat history into truncated horizontal tabs
where clicking `x` permanently deletes conversations, `+` discards active setup
drafts, fullscreen requires two `Escape` presses to close, dragged desktop
width resets on reopen, and phone tab-strip touches fight vertical sheet
swipes.

Delivery proceeds in three focused sequential work orders:
1. Assistant history sidebar and panel interaction logic (collapsible left
   `QuickChatHistorySidebar` inline when wide/fullscreen and overlay when
   narrow, compact `QuickChatHeader`, phone bottom `QuickChatHistoryDrawer`,
   recency-descending sort removing horizontal drag-reordering, explicit
   destructive `Delete` in conversation menus, lossless setup drafts, single
   `Escape` close, persisted desktop width, and explicit phone sheet top drag
   handle).
2. Upper conversation space and decision unity (Task Thread `Conversation | Details`
   switch, single session picker, top-pinned `ConfirmationCard` holds in both
   surfaces, and collapsed `ChangeReceipts`).
3. Lower/per-message space and visual unity (dissolved `ChatStatusBar`,
   4-control composer with `Options` popover/drawer, default-off slim
   `AnchoredLastPromptBar`, trimmed `MessageActions`, warm-paper conversation
   frame across headers/left sidebar/transcript/composer, and unified `<768px`
   / `pointer-coarse` 44px touch targets).

This package deliberately scopes the first pass to the Assistant panel and Task
Thread, deferring Today dashboard changes from
`docs/plans/conversation-usability-overhaul/`.

## Scope

### In scope

1. **Left conversation history sidebar & compact Assistant header**: retire the
   top horizontal `QuickChatTabStrip` and `@dnd-kit` horizontal tab reordering;
   render a compact active-conversation header (`QuickChatHeader`: sidebar
   toggle, active title, `+ New`, `Expand/Restore`, `Close`) paired with a
   collapsible left `QuickChatHistorySidebar` (~220px) that expands inline by
   default when Assistant panel width >= 760px or fullscreen and stays
   collapsed by default in narrow split mode (toggling as an in-panel left
   overlay so chat prose is never crushed). On phones (`<768px`), the header
   history trigger opens an inset bottom `Drawer` (`QuickChatHistoryDrawer`).
2. **Recency sorting, safe deletion, & draft retention**: sort persisted
   conversations by most recent activity descending (`lastSettledAtBySession`,
   `TaskSession.updated_at`, `started_at`) with no horizontal tab drag-sort;
   put Rename and destructive `Delete` (retaining `QuickChatDeleteDialog`)
   inside each persisted row's `...` / context menu instead of an unlabeled
   close `x`; keep discard `x` on unsent setup drafts; clicking `+` while on
   an active setup draft focuses it without discarding; switching ordinary vs
   configuration chat preserves text and attachments.
3. **Panel controls & phone sheet gestures**: single `Escape` closes the
   Assistant panel once no inner overlay (including the narrow left history
   overlay, dialogs, popovers, inline rename, or clarifications) claims it;
   persist dragged desktop width via `useAssistantPanelWidth` (defaulting to
   half usable content width when unset, clamped to viewport bounds); add an
   explicit top drag handle (`QuickChatSheetHandle`, `>=44px`) on phone sheets.
4. **Task Thread upper chrome, unified holds, and collapsed receipts**: single-row
   `TaskThreadHeader` with in-place `Conversation | Details` switch (keeping
   `TaskThreadBody` mounted via CSS hidden + `inert`), single session picker
   (`hideSessionsDropdown`), top-pinned `ConversationHolds` in both Assistant
   and Task Thread (`max-h-[25dvh]`, `border-2 border-ink-rule`, `outline`
   Cancel, AA dark destructive Confirm), and collapsed session-scoped
   `ChangeReceipts` (`Recent changes (N)`, localized `"None"` instead of `∅`).
5. **Slim composer, clean transcript rows, and warm-paper frame**: dissolve
   `ChatStatusBar` into at most 1 to 2 active transient pills plus floating
   `JumpToLatestButton`; distill desktop/phone `ChatInputToolbar` to <=4
   default controls (`Attach`, `Model`, `Options` popover/drawer, `Send`/`Stop`
   with unconditional `aria-label`); default `showAnchoredPromptBar` to `false`;
   trim `MessageActions` to `Copy`, timestamp, and `More`; suppress repeated
   consecutive `TimelineAuthor` headers; use semantic `<button>` in
   `ExpandableRow`; toast `handleCancelTurn` failures; extend warm-paper tokens
   across the full conversation frame (headers, left history sidebar,
   transcript, composer), purge raw Tailwind accent borders, enforce
   `--font-sans` at `<=72ch`, unify `<768px` / `pointer-coarse` 44px touch
   targets, and sync `DESIGN.md` and `docs/public/today-and-task-thread.md`.

### Out of scope

- Today dashboard layout, Goal Composer, Today KPI strip, and app sidebar width
  changes (deferred to a separate pass).
- Moving Assistant history into the main application sidebar (`AppSidebar`).
- New backend APIs, manual conversation pinning/reordering, workflow/executor
  changes, permission model changes, and standalone Office/Canvases redesigns.

## Mobile Design Contract

- **Desktop outcomes and mobile entry points**: Browsing conversation history,
  starting/renaming/deleting chats, resizing/closing Assistant, reading and
  replying in Assistant and Task Thread, inspecting Task `Details`, confirming
  holds, undoing receipts, and adjusting composer options deliver identical
  outcomes on desktop and phones with zero horizontal tab or toolbar scrolling.
- **Nearest shipped exemplars**: `mobile-menu-sheet.tsx` and
  `mobile-picker-sheet.tsx` (inset bottom `Drawer` with fixed header, internal
  scroll, and safe-area clearance) for both `QuickChatHistoryDrawer` and
  composer `Options`; `mobile-pill-button.tsx` for compact header triggers;
  `quick-chat-tab-item.tsx`'s `QuickChatTabActionMenu` for touch-safe row menus.
- **Mobile hierarchy and primary action**: Phone Assistant opens as a
  half-height bottom sheet (`54dvh`) topped by an explicit drag handle above
  one compact header (`[History] Active chat title [+] [Max] [X]`), keeping
  the transcript and 4-control composer immediately thumb-reachable; phone Task
  Thread opens directly into `Conversation` with one compact top bar
  (`[ < ] Title [Details] [...]`).
- **Presentation choices & rationale**:
  - Desktop left `QuickChatHistorySidebar` (~220px): inline when wide or
    fullscreen (`>=760px`) where horizontal room supports scanning history
    beside `72ch` prose; collapsed overlay in narrow split mode so active chat
    reading width stays intact.
  - Phone inset bottom `Drawer` (`QuickChatHistoryDrawer`) for switching or
    starting conversations: temporary navigation choice fits Kandev's bottom
    drawer language, avoids a squeezed side pane on 390px screens, and removes
    horizontal tab scrolling completely.
  - Explicit top drag handle (`QuickChatSheetHandle`, 44px hit area) on phone
    Assistant sheets so vertical expand/restore never conflicts with content.
  - In-place `Conversation | Details` body swap in Task Thread so inspecting
    context preserves mounted conversation state.
  - Inset bottom `Drawer` for composer `Options` and message `More` on phones
    (`Popover`/menu on desktop).
- **Scroll owner, viewport, safe area, and touch targets**: Active transcript
  and left history list each own one vertical `min-h-0 flex-1 overflow-y-auto
  overscroll-contain` region inside `h-dvh` / sheet bounds with `pb-safe`
  clearance; top-pinned holds cap at `25dvh`; all `<768px` and `pointer-coarse`
  interactive controls measure `>=44px` with zero horizontal document overflow.
- **Shared logic vs presentation**: Store slices (`quick-chat-actions`,
  `useQuickChatCloseActions`, `useQuickChatSetupDraft`), recency sorting,
  rename/delete handlers, hold confirmation, receipt undo, and submit handlers
  remain shared; only desktop sidebar vs phone bottom `Drawer` and `Popover`
  vs `Drawer` containers branch on `useResponsiveBreakpoint` and
  `useTouchDrawer`.
- **Mobile Playwright coverage**: Extend
  `tests/chat/mobile-quick-chat-tabs.spec.ts` (updated for `QuickChatHistoryDrawer`),
  `tests/chat/mobile-chat-status-bar.spec.ts`,
  `tests/task-thread/task-thread.spec.ts`, and
  `tests/today/goal-task.spec.ts` under `mobile-chrome`.

## Technical approach

### 1. Assistant left history sidebar & panel interaction logic (Task 01)

- `apps/web/components/quick-chat/quick-chat-history-sidebar.tsx` (new),
  `quick-chat-header.tsx` (new), and `quick-chat-history-row.tsx` (replacing
  the horizontal `quick-chat-tab-strip.tsx` / `quick-chat-tab-item.tsx` UI and
  removing `@dnd-kit` horizontal tab sorting):
  - `QuickChatHeader` renders `[Sidebar toggle]` (opens left rail on desktop /
    `QuickChatHistoryDrawer` on phone), active conversation title (or setup
    heading), `[+ New chat]`, `[Expand/Restore]`, and `[Close]`.
  - `QuickChatHistorySidebar` renders `[+ New chat]` at top, any active unsent
    setup draft row (with discard `x`), and persisted workspace conversations
    sorted by recency descending (`max(lastSettledAtBySession[id],
    taskSessions.items[id]?.updated_at, taskSessions.items[id]?.started_at)`).
    Each persisted row renders working spinner, full single-line truncated
    title, inline rename support, and a `...` menu (plus desktop right-click
    `ContextMenu`) with `Rename` and destructive `Delete` (`QuickChatDeleteDialog`).
    Auto-scrolls the active row into view vertically on selection change.
  - Measure panel container width (via `ResizeObserver` / host `expanded`
    state): wide/fullscreen (`>=760px` or `expanded`) defaults sidebar open
    inline (`w-[220px] shrink-0 border-r`); narrow split (`<760px`) defaults
    sidebar collapsed and renders it as an in-panel left overlay with backdrop
    when opened (closed on chat pick, backdrop click, or `Escape`).
  - On phones (`<768px`), render `QuickChatSheetHandle` (`>=44px` drag handle)
    above `QuickChatHeader`, and open `QuickChatHistoryDrawer` (inset bottom
    `Drawer` reusing `QuickChatHistoryRow` items).
- `apps/web/components/quick-chat/quick-chat-modal.tsx` &
  `apps/web/components/quick-chat/use-quick-chat-modal.ts`:
  - Clicking `+` when already on a setup tab focuses the existing setup
    composer without calling `discardSetupDraft()`; switching `chat <-> config`
    preserves draft text and attachments.
  - In `QuickChatPanelFrame`, let inner layers (including narrow history
    overlay, dialogs, inline rename, clarifications) claim `Escape` first;
    otherwise call `onClose()` directly in one press (clearing `expanded`) and
    restore focus.
- `apps/web/components/assistant/assistant-panel-host.tsx`,
  `use-assistant-panel-width.ts`, and `right-side-panel.tsx`: stop resetting
  chat width on `show("chat")`; persist dragged desktop chat width (defaulting
  to half usable content width only when unset, clamped to `[320, width - 280]`).

### 2. Task Thread Details, unified top-pinned holds, and collapsed receipts (Task 02)

- `apps/web/components/task-thread/task-thread-header.tsx`, `task-thread.tsx`,
  and new `task-thread-details.tsx`: single-row compact header with in-place
  `Conversation | Details` switch; hide `TaskThreadBody` via CSS `hidden` +
  `inert` so scroll, active stream, draft, and attachments survive toggles;
  pass `hideSessionsDropdown` to `TaskChatPanel`.
- `apps/web/components/quick-chat/quick-chat-content.tsx`,
  `conversation-holds.tsx`, `confirmation-card.tsx`, and `change-receipts.tsx`:
  pin `ConversationHolds` and collapsed `ChangeReceipts` (`Recent changes (N)`,
  localized `"None"` instead of `∅`) at the top of both Assistant and Task
  Thread (`max-h-[25dvh]`, `border-2 border-ink-rule`, `outline` Cancel, AA
  dark destructive Confirm).

### 3. Slim composer, clean message rows, and unified warm-paper frame (Task 03)

- Dissolve 14-slot `ChatStatusBar` into at most 1 to 2 transient pills plus
  floating `JumpToLatestButton`; distill desktop/phone `ChatInputToolbar` to
  <=4 default controls (`Attach`, `Model`, `Options` Popover/Drawer,
  `Send`/`Stop` with unconditional `aria-label`); default
  `showAnchoredPromptBar` to `false`; trim `MessageActions` to `Copy`,
  timestamp, and `More`; suppress repeated consecutive `TimelineAuthor`;
  semantic `<button>` in `ExpandableRow`; toast `handleCancelTurn` failure;
  extend warm-paper tokens across headers, left history sidebar, transcript,
  optional anchored prompt strip, and composer; purge raw Tailwind accent
  borders; `--font-sans` at `<=72ch`; unify `<768px` / `pointer-coarse` 44px
  touch rules; update `DESIGN.md` and `docs/public/today-and-task-thread.md`.

This is the simplest sufficient design: it drops horizontal `@dnd-kit` tab
reordering and tab-order persistence noise, reuses existing `TaskSession`
timestamps, `QuickChatDeleteDialog`, `useAssistantPanelWidth`, and `@kandev/ui`
`Popover`/`Drawer` primitives with zero backend API or schema changes.

## ASCII UI preview

### UI-01: Assistant Panel — Desktop (Wide Inline vs Narrow Split) & Phone History Drawer (AC-TASKS-COMMAND-CENTER-002.7, AC-TASKS-COMMAND-CENTER-002.11, AC-TASKS-COMMAND-CENTER-002.12, AC-UI-ASSISTANT-TIMELINE-002.3)

Traditional collapsible left conversation sidebar replaces top horizontal tabs;
wide/fullscreen expands inline by default, narrow split collapses to an
on-demand overlay, and phones use an inset bottom `Drawer`.

```text
Desktop Assistant — Wide / Fullscreen (>=760px, left rail inline by default):
+------------------+-----------------------------------------------------+
| [+ New chat]     | [Sidebar]  Summarize open PRs    [+] [Restore] [X]  | <- fixed warm-paper bar
+------------------+-----------------------------------------------------+
| * Summarize open | ==[ Confirm action       [Cancel] [Confirm] ]====== | <- top-pinned <=25dvh
|   PRs        ... | [> Recent changes (1)]                              | <- closed by default
|   Fix OAuth  ... |                                ( Summarize open PRs)| <- single scroll region
|   Debug CI   ... |  Claude                                             |    (<=72ch --font-sans)
|   Config     ... |  Two pull requests are ready for review...          |
|                  |  [Copy]  1m ago  [...]                     [v New]  |
|                  |  +-----------------------------------------------+  |
|                  |  | Message assistant...                          |  | <- warm-paper composer
|                  |  | [Attach] [Claude 4.5 v] [Options v]  [ Send ] |  | <- <=4 default controls
|                  |  +-----------------------------------------------+  |
+------------------+-----------------------------------------------------+
  Left rail (~220px, recency-sorted): row [...] menu = Rename | Delete (destructive)

Desktop Assistant — Narrow Split (<760px, left rail collapsed by default):
+----------------------------------------------+
| [Sidebar] Summarize open PRs  [+] [Max] [X]  | <- [Sidebar] opens in-panel left overlay
+----------------------------------------------+
| [> Recent changes (1)]                       |
|                       ( Summarize open PRs ) |
|  Claude                                      |
|  Two pull requests are ready for review...   |
|  [Copy]  1m ago  [...]                       |
|  +----------------------------------------+  |
|  | Message assistant...                   |  |
|  | [Attach] [Claude 4.5 v] [Opts]  [Send] |  |
|  +----------------------------------------+  |
+----------------------------------------------+

Phone Assistant Sheet (390px, 54dvh -> 100dvh):   Phone History Bottom Drawer:
+----------------------------------+              +----------------------------------+
|              ======              | <- drag >=44 | Conversations                [X] |
| [History] Summarize... [+][M][X] | <- >=44px    | [+ New chat]                     |
+----------------------------------+              +----------------------------------+
| ==[ Confirm action Cancel|OK ]== |              | * Summarize open PRs       [...] |
| [> Recent changes (1)]           |              |   Fix OAuth redirect       [...] |
+----------------------------------+              |   Debug nightly CI         [...] |
|             ( Summarize PRs )    |              |   (pb-safe internal scroll)      |
| Two pull requests are ready...   |              +----------------------------------+
| [Copy] 1m [...]                  |
+----------------------------------+
| +------------------------------+ |
| | Message assistant...         | |
| | [+] [Model v] [Opts] [Send]  | | <- pb-safe; zero horizontal scroll
| +------------------------------+ |
+----------------------------------+
```

### UI-02: Task Thread — Desktop & Phone Conversation and Details (AC-TASKS-COMMAND-CENTER-001.3, AC-TASKS-COMMAND-CENTER-001.6, AC-TASKS-COMMAND-CENTER-003.1, AC-TASKS-COMMAND-CENTER-003.2, AC-TASKS-COMMAND-CENTER-004.9, AC-UI-ASSISTANT-TIMELINE-002.1, AC-UI-ASSISTANT-TIMELINE-002.2, AC-UI-ASSISTANT-TIMELINE-002.3)

Single-row warm-paper header with in-place `Conversation | Details` switch and
one session picker; `TaskThreadBody` stays mounted across toggles.

```text
Desktop Task Thread — Conversation:
+-------------------------------------------------------------------------+
| [<] Fix login redirect     [Conversation* | Details] [Session v] [...] | <- fixed warm-paper bar
+-------------------------------------------------------------------------+
| ==[ Confirm delete workflow?  (affected)     [Cancel] [Confirm] ]====== | <- top-pinned <=25dvh
| [> Recent changes (2)]                                                  | <- closed by default
+-------------------------------------------------------------------------+
|                                      ( Can we fix the callback URL? )   | <- single scroll region
|  (v) Read project context                                  3 steps >    |
|  Claude                                                                 |
|  I updated the OAuth redirect check and verified both login paths.      |
|  [Copy]  2m ago  [...]                                                  |
|                                                                [v New]  |
+-------------------------------------------------------------------------+
|  (Optional: 1-2 active pills only, e.g. [Queued: 1] or [Next: Review])  |
|  +-------------------------------------------------------------------+  |
|  | Reply to Claude...                                                |  |
|  | [Attach]  [Claude 4.5 v]  [Options v]                    [ Send ] |  | <- <=4 visible controls
|  +-------------------------------------------------------------------+  |
+-------------------------------------------------------------------------+

Desktop Task Thread — Details (same header + top-pinned holds kept mounted):
+-------------------------------------------------------------------------+
| [<] Fix login redirect     [Conversation | Details*] [Session v] [...] |
+-------------------------------------------------------------------------+
|  Outcome: Ready for review -- Updated OAuth redirect check              |
|  Description: ...                                                       |
|  Stages: [Plan] -> [Build] -> [Review*] -> [Done]        [Edit stages]  |
|  Code host: repo/app · feat/oauth-fix · PR #142 (Checks passing)        |
|  Task info: Dependencies · Autopilot · Task graph · Usage · Share       |
+-------------------------------------------------------------------------+

Phone Task Thread (390px):
+----------------------------------+
| [<] Fix login... [Details] [...] | <- single compact row, >=44px targets
+----------------------------------+
| ==[ Confirm action  Cancel|OK ]==|
| [> Recent changes (2)]           |
+----------------------------------+
|              ( Fix callback? )   |
| Updated redirect check...        |
| [Copy] 2m [...]                  |
+----------------------------------+
| +------------------------------+ |
| | Reply...                     | |
| | [+] [Model v] [Opts] [Send]  | |
| +------------------------------+ |
+----------------------------------+
```

### UI-03: Composer Options Popover / Drawer & Message Row (AC-UI-ASSISTANT-TIMELINE-001.1, AC-UI-ASSISTANT-TIMELINE-001.6, AC-UI-ASSISTANT-TIMELINE-002.1, AC-UI-ASSISTANT-TIMELINE-002.2)

```text
Desktop Composer [Options v] Popover (Phone: inset bottom Drawer):
+-----------------------------------+
| Mode            [Auto v]          |
| Plan mode       [Off / On]        |
| MCP servers     [3 active >]      |
| Context (@)     [2 files >]       |
| Enhance prompt                    |
| Reset context                     |
|-----------------------------------|
| Usage   18% context · $0.14 turn  | <- unified single usage readout
+-----------------------------------+

Message Row (default vs More menu):
  I updated the redirect check and verified both login paths.
  [Copy]  2m ago  [...]
                    +-----------------------+
                    | Favorite              |
                    | Show raw text         |
                    | Message details       |
                    | Fork conversation     |
                    | Model · 14s           |
                    +-----------------------+
```

Labels and widths are illustrative; all copy uses i18next across every locale
without Unicode em dashes. Structural choices (collapsible left history sidebar
inline when wide/fullscreen and overlay when narrow, phone inset bottom
`Drawer` history switcher, recency-descending order without horizontal tabs,
explicit destructive `Delete` in row menu, lossless setup drafts, single
`Escape` close, persisted desktop width, explicit phone top drag handle,
single-row Task Thread header with `Conversation | Details`, top-pinned holds,
collapsed receipts, <=4 default composer controls, dissolved `ChatStatusBar`,
warm-paper conversation frame, and 44px touch targets) are required.

## Tests

- `AC-TASKS-COMMAND-CENTER-002.7`, `002.11`, `002.12`, `004.12`:
  - `apps/web/components/quick-chat/quick-chat-history-sidebar.test.tsx`:
    recency-descending ordering, inline vs narrow-overlay mode, persisted row
    `...` menu with destructive `Delete` (no unlabeled `x`), setup draft
    discard `x`, and active row vertical reveal.
  - `apps/web/components/quick-chat/quick-chat-modal.test.tsx`: single `Escape`
    closes fullscreen Assistant (after inner overlay / narrow sidebar closes),
    clicking `+` on active setup preserves draft/attachments, kind switch
    preserves draft.
  - `apps/web/components/assistant/assistant-panel-host.test.tsx`: dragged
    desktop width persists across close/reopen and defaults to half width when
    unset.
  - `apps/web/components/quick-chat/quick-chat-header.test.tsx`: phone top drag
    handle expands/restores and history trigger opens `QuickChatHistoryDrawer`.
- `AC-TASKS-COMMAND-CENTER-001.3`, `001.6`, `001.9`, `003.1`, `003.2`, `003.8`, `004.9`:
  - `apps/web/components/task-thread/task-thread.test.tsx`: single-row header,
    `Conversation | Details` preserves mounted composer draft/scroll, single
    session picker, offline code-host note in Details.
  - `apps/web/components/assistant-holds/confirmation-card.test.tsx` &
    `apps/web/components/quick-chat/quick-chat-content.test.tsx`: top-pinned
    holds (`<=25dvh`, `border-2 border-ink-rule`, `outline` Cancel) in both
    Task Thread and Assistant.
  - `apps/web/components/quick-chat/change-receipt.test.tsx`: collapsed single
    row, empty omitted, disclosure preserved on updates, localized `"None"`.
- `AC-UI-ASSISTANT-TIMELINE-001.1`, `001.6`, `002.1`, `002.2`, `002.3`,
  `AC-TASKS-COMMAND-CENTER-005.1`, `005.3`, `005.4`, `005.5`, `005.7`:
  - `apps/web/components/task/chat/chat-status-bar.test.tsx`,
    `chat-input-toolbar.test.tsx`, `anchored-last-prompt-bar.test.tsx`,
    `messages/message-actions.test.tsx`, `messages/expandable-row.test.tsx`,
    `turn-group-message.test.tsx`.

## E2E tests

- `AC-TASKS-COMMAND-CENTER-002.7`, `002.11`, `002.12`:
  `apps/web/e2e/tests/chat/quick-chat.spec.ts` (`chromium`),
  `apps/web/e2e/tests/chat/mobile-quick-chat-tabs.spec.ts` (`mobile-chrome`).
- `AC-TASKS-COMMAND-CENTER-001.3`, `001.6`, `003.1`, `003.2`, `004.9`:
  `apps/web/e2e/tests/task-thread/task-thread.spec.ts` and
  `apps/web/e2e/tests/today/goal-task.spec.ts` (`chromium` + `mobile-chrome`).
- `AC-UI-ASSISTANT-TIMELINE-001.1`, `001.6`, `002.1`, `002.2`, `002.3`,
  `AC-TASKS-COMMAND-CENTER-005.5`:
  `apps/web/e2e/tests/chat/chat-status-bar.spec.ts`,
  `apps/web/e2e/tests/chat/mobile-chat-status-bar.spec.ts`, and
  `apps/web/e2e/tests/task-thread/task-thread.spec.ts` (`chromium` +
  `mobile-chrome`).

## Work orders

- [x] [Task 01: Replace horizontal Assistant tabs with collapsible left history sidebar, Escape, persisted width, and phone drawer](task-01-assistant-panel-tabs-and-gestures.md)
- [x] [Task 02: Separate Task Thread Details, unify top-pinned holds, and collapse receipts](task-02-thread-details-holds-and-receipts.md)
- [x] [Task 03: Distill composer, dissolve status bar, clean message rows, and unify warm-paper frame](task-03-slim-composer-rows-and-warm-paper.md)

## Verification results

- `python3 scripts/list-docs.py validate`: passed (493 decisions, 2,260 specifications).
- `python3 scripts/lint-spec-files.py --all`: passed.
- `node scripts/validate-public-docs.mjs`: passed (60 published docs pages).
- `pnpm --dir apps/web run i18n:check`: passed (9,958 keys referenced; `en`, `ja`, `ko`, `pt-pt`, `zh-cn`, `zh-hk`, `zh-tw`, `pseudo` complete; 0 em dashes; 0 non-JSX copy errors).
- `pnpm --dir apps/web run lint`: passed (0 warnings, 0 errors across 9,520 files).
- `NODE_OPTIONS="--max-old-space-size=8192" pnpm --dir apps/web exec tsc --noEmit`: passed (0 errors; note host glibc 2.31 blocks the prebuilt `tsrs` binary in `pnpm run typecheck`).
- `pnpm --dir apps/web run build`: passed (`rich-output:check` + production Vite build in 15.6s).
- `cd apps/web && pnpm exec vitest run components/quick-chat/ components/assistant/ components/assistant-holds/ components/task-thread/ components/task/chat/`: passed (262 test files, 2,716 tests, 0 failures).
- `git diff --check`: passed.
- Playwright E2E (`pnpm --dir apps/web run e2e:run --host -- --project=chromium tests/task-thread/task-thread.spec.ts`): backend Go binaries, web bundle, and fixture plugin compiled cleanly, then blocked at `e2e/fixtures/test-base.ts:280` because host `git 2.25.1` does not support `git init -b main` (requires `git >= 2.28` or Docker CI runner, neither available on this host).

## Risks

- Replacing horizontal `QuickChatTabStrip` with `QuickChatHistorySidebar` and
  `QuickChatHistoryDrawer` will require updating existing Quick Chat unit and
  Playwright tests that queried `quick-chat-tab`, horizontal drag-reordering,
  or tab `x` buttons.
- Persisting desktop Assistant width must clamp safely when the browser window
  shrinks so main content never collapses below 280px, and wide-vs-narrow
  sidebar breakpoint transitions must not reset active conversation scroll or
  draft state.
- Hiding `TaskThreadBody` during `Details` toggle must preserve mounted DOM,
  unsent drafts, attachments, and scroll position without leaking keyboard focus
  into the hidden view (`inert`).
- Moving secondary controls from `ChatStatusBar` and `ChatInputToolbar` into
  Task `Details` and composer `Options` will require updating E2E locators that
  previously queried top-level visible chips (`PRStatusChip`, `MCP`, `Mode`,
  `SessionsDropdown`).
- Extending warm-paper tokens to headers, left history sidebar, and composers
  must keep WCAG AA contrast in both light and dark modes.
