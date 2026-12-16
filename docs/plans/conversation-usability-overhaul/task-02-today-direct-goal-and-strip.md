---
id: task-02-today-direct-goal-and-strip
title: Streamline Today with direct Goal Composer, slim status strip, and 260px sidebar
status: pending
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-005
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-002.1
  - AC-TASKS-COMMAND-CENTER-002.6
  - AC-TASKS-COMMAND-CENTER-002.13
  - AC-TASKS-COMMAND-CENTER-005.3
  - AC-TASKS-COMMAND-CENTER-005.5
---

# Streamline Today with direct Goal Composer, slim status strip, and 260px sidebar

## Summary

Replace Today's tall SaaS KPI cards with a compact inline status strip and a
direct single-line Goal Composer so users can start work in one sentence
without passing through a developer configuration form. Flatten nested cards,
align automation failure counts, close Today error-recovery gaps, and narrow
the default desktop sidebar from 320px to 260px so split views stay spacious.

## In scope

- Add a direct single-line Goal Composer at the top of `TodayInboxPageClient`:
  typing a goal and clicking `Start` (or Enter) opens/focuses the Workspace
  Assistant and immediately starts/sends using workspace defaults (default
  agent profile, no setup detour). Optional agent/repository overrides stay
  behind a compact `Options` trigger.
- Surface `TodayStarters` directly beneath the Goal Composer on empty/quiet
  workspaces so clicking a starter populates the draft without sending.
- Replace the 4 tall `Summary` KPI cards (`text-3xl`, `p-4`) with one slim
  inline status strip (`Needs you`, `Running`, `Done (24h)`, `Automation
  failures`) on desktop (compact 2x2 pill strip on phones), using the exact
  same latest-failure count in both the strip and the `TodayAutomations` group
  badge.
- Remove card-inside-card nesting by letting `TodayGroup` frame `TodayRowList`
  and `TodayNeedsYou` items directly without a second bordered white card.
- Replace `IconSparkles` on the Assistant button with a plain-spoken icon
  (e.g. `IconMessageCircle`), omit the duplicate `InboxLink` in Today's topbar
  when the desktop sidebar already displays Inbox, fold secondary topbar
  actions into a labeled overflow menu on narrow screens instead of five
  icon-only buttons, and ensure touch targets meet 44px on `<768px` and
  `pointer-coarse`.
- Add inline `Retry` for `failed === "error"` and full-list links for truncated
  sources in `TodayNeedsYou`, add `motion-safe:animate-spin` to running
  `TodayTaskRow` icons, and reduce `APP_SIDEBAR_EXPANDED_WIDTH` from `320` to
  `260`.

## Out of scope

Task Thread header/Details, `ChatStatusBar`, `ChatInputToolbar`, or warm-paper
conversation theming (Tasks 01, 03, and 04).

## Acceptance

1. Submitting a sentence in Today's Goal Composer opens the Assistant panel or
   phone sheet and dispatches that goal using workspace defaults without
   stopping on `QuickChatSetup`; empty Today displays starter chips below the
   composer.
2. Today renders the slim 4-count status strip (matching `TodayAutomations`'s
   failure count on initial load) and un-nested section lists, with inline
   Retry on failed-inbox errors and animated running task icons.
3. On 1280px desktop with the default 260px sidebar and half-width Assistant
   open, and on 390px phone viewports, Today keeps readable actions, zero
   horizontal document overflow, and 44px touch targets.

## ASCII UI preview

See `UI-03` in [plan.md](plan.md#ascii-ui-preview).

```text
Desktop Today:
| Today                               [Defaults] [History] [Assistant]    |
| [ What should we work on next?               [Options]      [ Start ] ] |
| [Needs you: 2]   [Running: 3]   [Done 24h: 4]   [Auto failures: 1]      |
| Needs you (2)                   | Automation failures (1)               |
| Running (3)                     | Done (24h) (4)                        |

Phone Today (390px):
| Today             [...] [Menu]   |
| [ What should we work on? [Go] ] |
| [Needs: 2]  [Run: 3]             |
| [Done: 4]   [Auto fail: 1]       |
| Needs you (2) ...                |
```

## Likely files

- `apps/web/app/today/today-inbox-page-client.tsx`
- `apps/web/components/today-inbox/today-group.tsx`
- `apps/web/components/today-inbox/today-needs-you.tsx`
- `apps/web/components/today-inbox/today-automations.tsx`
- `apps/web/components/today-inbox/today-task-row.tsx`
- `apps/web/components/today-inbox/today-starters.tsx`
- `apps/web/components/quick-chat/quick-chat-setup.tsx`
- `apps/web/lib/layout/app-sidebar-geometry.ts`
- `apps/web/src/locales/*/today.json` and `apps/web/src/locales/*/common.json`
- `apps/web/e2e/tests/today/today-inbox.spec.ts`
- `apps/web/e2e/tests/today/mobile-today-inbox.spec.ts`
- `apps/web/e2e/tests/today/home-conversation.spec.ts`

## Dependencies

None (Wave 1).

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test today-inbox today-automations today-needs-you app-sidebar)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/today/(today-inbox|mobile-today-inbox|home-conversation).spec.ts')
```

## Results

Pending.
