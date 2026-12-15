---
id: task-03-visual-world-and-shell
title: Replacement visual world, slim rail, single assistant host
status: done
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-004.4
  - AC-TASKS-COMMAND-CENTER-005.1
  - AC-TASKS-COMMAND-CENTER-005.2
  - AC-TASKS-COMMAND-CENTER-005.3
  - AC-TASKS-COMMAND-CENTER-005.4
  - AC-TASKS-COMMAND-CENTER-005.6
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Work Order 03: Replacement visual world, slim rail, single assistant host

## Summary

Choose the new visual world with the user, replace the theme tokens, and
reduce the shell to the slim rail and one assistant host.

## Scope

- Run `/impeccable` on the Today Inbox surface as a replacement world: the
  direction round with the user, direction contract in the surface brief.
  PRODUCT.md must first reflect the primary user decided on 2026-12-10 (directs
  AI, does not read code); run `/impeccable init` to update it.
- Replace light and dark tokens in `apps/packages/theme/src/globals.css` and
  `apps/web/app/globals.css`; one reserved attention role for `Needs you`.
- `apps/web/src/app-shell.tsx`: replace `ConfigChatProvider`,
  `QuickChatProvider`, `WorkspaceCopilotHost` with one assistant host that owns
  the assistant panel (desktop) / sheet (phone) across routes.
- `apps/web/components/app-sidebar/`: rail = Today (count), Board, active task
  list, Setup footer. Remove threads, canvases, office, configuration chat
  entries.
- Write `DESIGN.md` from the built world at the end (Impeccable documenter).

## ASCII UI preview

See [plan.md UI-06](plan.md#ui-06-rail-and-system-setup).

```text
rail: Today (count) | Board | ACTIVE task list | ... | Setup (footer)
```

## Exclusions

- New routes and page compositions (04, 05, 06).

## Implementation acceptance conditions

1. Direction contract recorded; tokens and `DESIGN.md` describe the same world.
2. The default rail includes the agreed folded Integrations group alongside the four destinations; the assistant panel stays open
   across route changes.
3. Status indicators pass AA in light and dark with icon and label.

## Verification commands

```bash
cd apps && pnpm --filter @kandev/web typecheck
cd apps && pnpm --filter @kandev/web lint
cd apps && pnpm --filter @kandev/web test -- app-sidebar
```

## Likely files and dependencies

- `PRODUCT.md`, `DESIGN.md`
- `apps/packages/theme/src/globals.css`, `apps/web/app/globals.css`
- `apps/web/src/app-shell.tsx`, `apps/web/components/app-sidebar/`

## Results

- Direction contract recorded in the surface brief; replacement tokens and
  fonts shipped (`177c51eef7`).
- Rail: Automations and Canvases left the default desktop kanban rail; they
  stay reachable from workspace settings, the phone menu, saved custom
  layouts, and the command palette. Integrations stays in the rail, folded by
  default, for provider dashboards and plugin
  integration pages (user decision, 2026-12-10).
- Assistant host: one shell-owned panel replaces the quick chat dialog, the
  Settings configuration popover, and the copilot's own panel. Quick chat and
  the copilot render into it, one at a time. Configuration restart moved to a
  bar above the configuration conversation. Work order 04 renamed the panel
  `Assistant` in every locale.

At 1280px with the sidebar expanded, the Assistant and task panels now
default to 440px. A saved width still takes precedence. The desktop starter
flow kept its draft visible while opening Board. The navigation and quick
chat composer checks also passed. The integration disclosure stays available
as recorded above. The six Task Thread outcomes now pair an icon with a label. Chromium
measurements against the built theme background ranged from 5.54 to 9.41
in light mode and 5.26 to 10.41 in dark mode. This check covers the thread
header. The default rail still includes the integrations disclosure.

The user service distinguishes default and explicitly saved layouts. The
default desktop rail shows the Today attention badge, Board, the collapsed
Integrations group, tasks and System Setup. The separate Inbox opens from
Today's header. Optional rows remain available through customization.
Desktop Chromium verified the default rail, saved coordinator visibility
and the Assistant across navigation. Mobile Chrome verified the full menu,
first customization and saving the same layout in Settings.

The product and design guides describe the single conversation and external
review flow. Today uses the question and review colors, outlined confirmation
cards and receipt stamps. The available content width determines when the
360px Done and Running column stacks below Needs you. Within Needs you, a
single ordered list preserves time order and space for inline answers.

At 1440px and 390px, light and dark Chromium checks found no document
overflow. The desktop Today badge now follows the active workspace across
routes. A compact task ID lookup supplies blocked and permission candidates.
The badge excludes tasks already represented by a dedicated attention row.
The five mobile journeys passed. Full status contrast and reduced-motion
coverage across all decision types remain open.

Desktop Chromium verified that the Today count survived navigation to a
blocked task and a full reload. It cleared while still in the thread when
the task resumed. A pending deletion counted once in the thread and on
Today, then disappeared on confirmation. The phone Today and Task Thread
checks passed. Backend tests covered workspace denial, hidden tasks,
clarification-only tasks and competing permission requests.

A task deletion requested through MCP appeared in the thread and Today.
With reduced motion enabled, Chromium and mobile Chrome verified both
themes, 44px phone actions, no page overflow, successful confirmation and
persisted deletion. Axe found no WCAG 2.1 A/AA violations in the scoped
confirmation cards after the dark confirmation text contrast fix.

Desktop Chromium and mobile Chrome also verified answering a pinned
question in Today, approving a permission request in light mode and
denying one in dark mode. The agent received each answer and permission
outcomes survived reload. With reduced motion enabled the tested controls
had no effective transitions. Phone actions measured at least 44px in
both dimensions. Axe reported no WCAG 2.1 A/AA violations in the tested
question panels, Today rows or permission controls after the contrast
fixes. This coverage excludes review and failure rows.

Today review and failure rows passed desktop and mobile Chromium checks
in light and dark themes. With reduced motion enabled the task links
had no active transition. Scoped axe scans found no WCAG 2.1 A/AA
violations. The grouped review linked both pull requests, opened the
correct thread and disappeared after both requests closed. The failure
reason wrapped on phones and its link opened the failed thread.

The final web lint run reported zero warnings and errors across 9,495 files.
The WSL host lacks the glibc version required by the default tsrs launcher.
The rich output catalog check and the installed static musl build of the
same tsrs version passed with the package's no-emit and fast options.
Two Playwright runs passed all 29 delivery, decision, configuration and
thread cases and all 12 Today and in-place configuration cases. The phone
stage editor test measures Apply and Undo after the sheet transition.
