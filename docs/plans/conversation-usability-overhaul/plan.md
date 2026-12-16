---
created: 2026-12-16
status: draft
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

# Conversation and Today Usability Overhaul

## Overview

Reclaim reading space and interaction clarity across Task Thread, the Workspace
Assistant panel, and Today. Current conversation views stack 10 to 13 layers of
chrome (two-row header, pinned holds/receipts, sticky prompt overlay, 14-slot
status bar, and 10 to 14 composer toolbar controls) with eight simultaneous
control duplications and three colliding visual styles, while Today leads with
tall SaaS metric cards and hides direct goal entry behind a setup form.

This unified plan absorbs and supersedes the narrower draft
`docs/plans/task-conversation-space/plan.md` (which covered only the Task
Thread header and `ChangeReceipts` disclosure) so upper-chrome, lower-chrome,
message rows, Today entry, warm-paper visual unity, and phone ergonomics ship
as one coherent design.

## Scope

### In scope

1. Task Thread `Conversation | Details` switch, single session picker, top-pinned
   decisions (`border-2 border-ink-rule`, equal-weight `Cancel`) across both
   Task Thread and Assistant, and collapsed `ChangeReceipts` disclosure.
2. Today compact inline status strip (matching automation failure count),
   direct one-line Goal Composer (auto-using workspace defaults and opening
   Assistant on submit), inline `TodayStarters`, un-nested section lists,
   plain-spoken Assistant icon, failed-inbox retry, animated running indicator,
   and 260px default desktop sidebar width.
3. Composer and transcript distill: dissolve the 14-slot `ChatStatusBar` into
   at most 1 to 2 transient pills plus floating `Jump to latest`, reduce
   `ChatInputToolbar` to at most four visible controls (`Attach`, `Model`,
   `Options` popover/drawer, `Send`/`Stop`), default-off slim
   `AnchoredLastPromptBar`, trimmed `MessageActions` (`Copy`, timestamp,
   `More`), suppressed repeated `TimelineAuthor`, cancel-failure toast, and
   missing `aria-label` / semantic button fixes.
4. Warm-paper visual unity across the entire conversation frame (header, tab
   strip, transcript, anchored prompt strip, composer) in light and dark
   themes, removal of legacy Tailwind accent borders, `72ch` prose width and
   inherited `--font-sans` in `.markdown-body`, unified `<768px` and
   `pointer-coarse` 44px touch rules, explicit phone Assistant drag handle, and
   documentation updates (`DESIGN.md`, `docs/public/today-and-task-thread.md`).

### Out of scope

No new backend APIs, workflow engine changes, permission changes, worktree or
executor modifications, or standalone Office/Canvases redesigns.

## Mobile Design Contract

- **Desktop outcomes and mobile entry points**: Starting a goal from Today,
  triaging `Needs you`, reading/replying in Task Thread, inspecting Details,
  and adjusting composer options work identically on desktop and phones without
  a blocking setup screen or horizontal toolbar scroll.
- **Nearest shipped exemplars**: `mobile-menu-sheet.tsx` (inset bottom `Drawer`
  with fixed header and safe-area scrolling) for composer `Options`;
  `mobile-picker-sheet.tsx` / `mobile-pill-button.tsx` for compact header
  session switching; `today-needs-you.tsx` for single-column slip stacks.
- **Mobile hierarchy and primary action**: Today leads with the Goal Composer
  and slim 4-count status strip above `Needs you`; Task Thread opens directly
  into `Conversation` with one compact top bar (`[<] Title [Details] [...]`);
  Assistant opens as a half-height bottom sheet with an explicit top drag
  handle so vertical resize never fights horizontal tab scroll.
- **Presentation choices**: Inline direct Goal Composer on Today; in-place
  `Conversation | Details` body swap in Task Thread; inset bottom `Drawer` for
  composer `Options` and message `More` actions on phones (`Popover` / menu on
  desktop).
- **Scroll owner, viewport, safe area, and touch targets**: Each view keeps one
  primary `min-h-0 flex-1 overflow-y-auto overscroll-contain` scroll region
  inside `h-dvh` with `pb-safe` clearance; pinned holds cap at `25dvh`; all
  phone (`<768px`) and `pointer-coarse` interactive controls meet `44px`
  measured hitboxes with zero horizontal document overflow.
- **Shared logic vs presentation**: Store slices, session resumption, hold
  confirmation, change receipts, and submit handlers stay shared; only chrome
  containers branch on `useResponsiveBreakpoint` and `useTouchDrawer`.
- **Mobile Playwright coverage**: Extend `mobile-today-inbox.spec.ts`,
  `task-thread.spec.ts`, and `goal-task.spec.ts` under `mobile-chrome`.

## ASCII UI preview

### UI-01: Task Thread — Desktop Conversation and Details (AC-001.3, AC-001.6, AC-003.1-2, AC-UI-002.1-3, AC-005.1)

Fixed warm-paper header and pinned band above a single scrolling transcript
body (`max-w-[72ch]` prose) and slim 4-control composer footer.

```text
+-------------------------------------------------------------------------+
| [<] Fix login redirect     [Conversation* | Details] [Session v] [...] | <- fixed warm-paper bar
+-------------------------------------------------------------------------+
| ==[ Confirm delete workflow?  (affected)     [Cancel] [Confirm] ]====== | <- pinned <=25dvh (2px ink)
| [> Recent changes (2)]                                                  | <- closed by default
+-------------------------------------------------------------------------+
|                                      ( Can we fix the callback URL? )   | <- single scroll region
|  (v) Read project context                                  3 steps >    |
|  Claude                                                                 |
|  I updated the OAuth redirect check and verified both login paths.      |
|  [Copy]  2m ago  [...]                                                  |
|                                                                [v New]  | <- floats only when scrolled up
+-------------------------------------------------------------------------+
|  (Optional: 1-2 active pills only, e.g. [Queued: 1] or [Next: Review])  |
|  +-------------------------------------------------------------------+  |
|  | Reply to Claude...                                                |  | <- warm-paper composer
|  | [Attach]  [Claude 4.5 v]  [Options v]                    [ Send ] |  | <- <=4 visible controls
|  +-------------------------------------------------------------------+  |
+-------------------------------------------------------------------------+

When [Details*] is selected (same warm-paper header + pinned holds kept mounted):
+-------------------------------------------------------------------------+
| [<] Fix login redirect     [Conversation | Details*] [Session v] [...] |
+-------------------------------------------------------------------------+
|  Outcome: Ready for review  —  Updated OAuth redirect check             |
|  Description: ...                                                       |
|  Stages: [Plan] -> [Build] -> [Review*] -> [Done]        [Edit stages]  |
|  Code host: repo/app · feat/oauth-fix · PR #142 (Checks passing)        |
|  Task info: Dependencies · Autopilot · Usage · Share                    |
+-------------------------------------------------------------------------+
```

### UI-02: Task Thread & Assistant — Phone (AC-001.3, AC-002.12, AC-003.1, AC-UI-002.1-3, AC-005.5)

Phone Task Thread keeps one compact row (`>=44px` touch targets) and replaces
horizontal toolbar scrolling with a bottom `Options` drawer. Phone Assistant
adds an explicit drag handle above the tab strip.

```text
Phone Task Thread (390px):             Phone Assistant Sheet (54dvh -> 100dvh):
+----------------------------------+   +----------------------------------+
| [<] Fix login... [Details] [...] |   |              ======              | <- explicit drag handle
+----------------------------------+   | [Chat 1] [+]          [Max] [X]  | <- horizontal tabs only
| ==[ Confirm action  Cancel|OK ]==|   +----------------------------------+
| [> Recent changes (2)]           |   | ==[ Confirm action  Cancel|OK ]==| <- top-pinned, <=25dvh
+----------------------------------+   | [> Recent changes (1)]           |
|              ( Fix callback? )   |   +----------------------------------+
| (v) Read files       3 steps >   |   |  ( Start a PR review task )      |
| Updated redirect check...        |   |  Created task #42...             |
| [Copy] 2m [...]                  |   +----------------------------------+
+----------------------------------+   | +------------------------------+ |
| +------------------------------+ |   | | Message assistant...         | |
| | Reply...                     | |   | | [+] [Model v] [Opts] [Send]  | |
| | [+] [Model v] [Opts] [Send]  | |   | +------------------------------+ |
| +------------------------------+ |   +----------------------------------+
+----------------------------------+
  (pb-safe clearance; [Opts] opens inset bottom Drawer: Mode, MCP, @Context,
   Plan, Enhance, Reset context, Usage)
```

### UI-03: Today Dashboard — Desktop and Phone (AC-002.1, AC-002.6, AC-002.13, AC-005.5)

Replaces the 4 tall SaaS KPI cards with a direct single-line Goal Composer and
compact status strip, removes nested cards inside cards, and uses one
consistent automation failure count.

```text
Desktop Today (sidebar 260px):
+-------------------------------------------------------------------------+
| Today                               [Defaults] [History] [Assistant]    |
+-------------------------------------------------------------------------+
| +---------------------------------------------------------------------+ |
| | What should we work on next?               [Options]      [ Start ] | | <- direct Goal Composer
| +---------------------------------------------------------------------+ |
|  (Quiet workspace only: [Starter 1] [Starter 2] [Starter 3])            |
|                                                                         |
| [Needs you: 2]   [Running: 3]   [Done 24h: 4]   [Auto failures: 1]      | <- slim status strip
|                                                                         |
| Needs you (2)                         | Automation failures (1)         | <- single bordered card
|   [Pink slip: Question  Answer]       |   Nightly sync · Failed  Retry  |    per group (no nested
|   [2px ink: Hold   Cancel | Confirm]  |                                 |    card-in-card)
|                                       | Done (24h) (4)                  |
| Running (3)                           |   Fix OAuth — Redirect fixed    |
|   (o) Refactor billing                |   [Show earlier (6)]            |
+-------------------------------------------------------------------------+

Phone Today (390px, single column):
+----------------------------------+
| Today             [...] [Menu]   | <- secondary actions folded, labeled
+----------------------------------+
| +------------------------------+ |
| | What should we work on? [Go] | | <- immediate goal input
| +------------------------------+ |
| [Needs: 2] [Run: 3]              | <- compact 2x2 pill strip (not tall KPI cards)
| [Done: 4]  [Auto fail: 1]        |
|                                  |
| Needs you (2)                    |
|   [Pink slip: Question  Answer]  |
| Running (3) ...                  |
| Automation failures (1) ...      |
| Done (24h) (4) ...               |
+----------------------------------+
```

### UI-04: Composer Options Popover / Drawer & Message Row (AC-UI-002.1-2, AC-UI-ASSISTANT-TIMELINE-001.1, .6)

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
without Unicode em dashes. Structural choices (≤4 default composer controls,
single-row Task Thread header with `Conversation | Details`, top-pinned
decisions, collapsed receipts, slim Today strip + Goal Composer, warm-paper
conversation frame, and 44px touch targets) are required.

## Work orders and dependency order

- **Wave 1 (parallel-safe candidates)**
  - [ ] [Task 01: Task Thread Details switch, top-pinned decisions, and collapsed receipts](task-01-task-thread-details-and-receipts.md)
  - [ ] [Task 02: Today direct Goal Composer, compact status strip, and split-view sidebar width](task-02-today-direct-goal-and-strip.md)
- **Wave 2 (depends on Task 01)**
  - [ ] [Task 03: Slim 4-control composer, dissolved ChatStatusBar, and clean message rows](task-03-slim-composer-and-message-rows.md)
- **Wave 3 (depends on Task 01, Task 02, Task 03)**
  - [ ] [Task 04: Unified warm-paper conversation frame, typography/contrast, and mobile parity polish](task-04-warm-paper-frame-and-mobile-polish.md)

## Risks

- Hiding `TaskThreadBody` during `Details` toggle must preserve mounted DOM,
  unsent drafts, attachments, and scroll position (use CSS hidden/inert rather
  than unmounting).
- Moving controls out of `ChatStatusBar` and `ChatInputToolbar` into `Details`
  and `Options` will require updating E2E locators that previously queried
  top-level visible chips (`PRStatusChip`, `MCP`, `Mode`, `SessionsDropdown`).
- Extending warm-paper tokens to headers and composers must preserve WCAG AA
  contrast in both light and dark modes across all nested buttons, badges, and
  destructive confirmation cards.

## Verification strategy

Each work order runs targeted Vitest unit/component tests, `typecheck`, `lint`,
`i18n:check`, and focused desktop + `mobile-chrome` Playwright specs after
rebuilding the web bundle (`make build-web` / `e2e:run`). Spec and public doc
validators run at completion:
`python3 scripts/list-docs.py validate`,
`python3 scripts/lint-spec-files.py --all`, and
`node scripts/validate-public-docs.mjs`.

## Verification results

Pending implementation.
