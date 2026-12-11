---
id: task-06-in-place-config-and-system-setup
title: In-place configuration overlays and System Setup
status: done
wave: 3
depends_on:
  - task-01-assistant-parity-and-change-journal
  - task-03-visual-world-and-shell
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-004.1
  - AC-TASKS-COMMAND-CENTER-004.2
  - AC-TASKS-COMMAND-CENTER-004.3
  - AC-TASKS-COMMAND-CENTER-004.5
  - AC-TASKS-COMMAND-CENTER-004.6
  - AC-TASKS-COMMAND-CENTER-004.7
  - AC-TASKS-COMMAND-CENTER-005.5
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Work Order 06: In-place configuration overlays and System Setup

## Summary

Daily configuration opens on the object the user is looking at and produces
the same receipt and undo as the assistant. `/settings/*` collapses to one
`/setup` page with redirects.

## Scope

- Overlays in `apps/web/components/in-place-config/`: workflow stages and
  instructions, workspace defaults, repository selection; desktop sheet, phone
  drawer; scope label next to apply; journaled endpoints; receipt with undo.
- Entry points: board column header, task header stage chip, task card chips,
  inbox overflow menu.
- `/setup` single page with four sections; return-to-route and draft
  preservation via `SettingsNavigationProvider`.
- Redirect table for every moved `/settings/*` path.

## ASCII UI preview

See [plan.md UI-05, UI-06](plan.md#ui-05-in-place-overlay-desktop-sheet--phone-drawer).

```text
| Workflow: Delivery        [x] |
| 1 Plan  2 Build  3 QA review  |
| [+ Add stage]                 |
| Scope: This workspace [Apply] |
```

## Exclusions

- Rewriting integration OAuth pages; they move under `/setup` unchanged.

## Implementation acceptance conditions

1. Adding a stage from the board header applies without leaving the board,
   keeps composer text, and can be undone from the receipt.
2. Every former `/settings/*` URL lands on a working overlay or `/setup`
   section.

## Verification commands

```bash
cd apps && pnpm --filter @kandev/web test -- in-place-config settings-redirects
cd apps && pnpm --filter @kandev/web e2e -- in-place-config.spec.ts
```

## Likely files and dependencies

- `apps/web/components/in-place-config/` (new)
- `apps/web/src/spa-routes.tsx`, settings route components

## Results

Decisions (2026-12-11): pages with no in-place home become extra System Setup
sections (Preferences, Workspace, Administration); System Setup is an index
that opens the existing settings pages instead of a rewrite.

Slice 1 (System Setup, behind `features.todayInbox`):

- `/system-setup` page (`components/system-setup/`): seven sections, rows from
  the settings menu model with the same access gating, plugin `settings-nav`
  slot under Connections, close button returning to the prior route.
- The rail gear becomes `System Setup`; the sidebar no longer swaps to the
  settings tree; bare `/settings` redirects to `/system-setup`; settings pages
  show a back link to System Setup without the extra Settings crumb, and their
  close button is visible on desktop too.
- Path changed from the planned `/setup`, which is the first-run account page.
  Settings pages keep their `/settings/*` URLs, so old links keep working
  without a redirect table.
- Checked in the dev server at 1440 and 390 widths: rail entry, a row opening
  Executors, and close returning to the task; no overflow, no page errors.
- `system-setup.spec.ts` and `mobile-system-setup.spec.ts` are written but not
  run locally (`git init -b` is unavailable).

Slice 2 (stage overlay from the board, behind `features.todayInbox`):

- `POST /api/v1/workflow/steps` now returns the journaled change next to the
  step fields (`change`), so the in-place editor gets the same receipt and
  undo as the assistant.
- `InPlaceSheet` (right sheet on desktop, bottom sheet on a phone, route kept
  mounted) is shared with the Task Thread panels.
- `Edit stages` sits in each desktop column header and next to the phone
  column switcher. The overlay lists the workflow's stages, adds a stage with
  `Scope: This workspace` beside Apply, and shows a receipt with Undo for each
  change made there. Changes made outside a conversation stay in the overlay,
  not the session-keyed store.
- Checked in the dev server at 1440 and 390 widths: add, receipt, undo
  (stage removed), close back to the board; no overflow, no page errors.
- `in-place-config.spec.ts` and `mobile-in-place-config.spec.ts` are written
  but not run locally.

Slice 3: selecting a stage in the overlay opens an editor for its name and
instructions. `PUT /api/v1/workflow/steps/:id` now returns its journaled
change too. The editor reads the stage's stored instructions before enabling
Apply and sends only changed fields, so an edit never rewrites instructions
the board's copy of the step did not carry. Checked live at both widths:
rename with instructions, receipt, undo of the edit and of the create.

Slice 4: the Task Thread header has the same `Edit stages` entry beside the
stage bar. The overlay now takes a workflow ID and reads stages through
`useWorkflowStepsById`, which loads them when the board is not in memory and
refreshes on stage events. Checked live from the task page and the board at
both widths. An E2E case covers unsent composer text surviving the overlay
(AC-004.3).

Slice 5: workspace defaults. New journal kind `workspace.defaults` (default
agent) with an inverse that conflicts when the default changed since; `PATCH
/api/v1/workspaces/:id` returns the change. A `Workspace defaults` action in
the Today header opens an overlay with the default agent and the scope note.
Receipts now wrap to two lines so the changed value stays visible on a phone.
Checked live at both widths: set, receipt, undo restores the previous value.
The workspace has no approval-preference setting, so none is offered. The
task card entry point is the assistant task card workflow chip from WO04;
a kanban card menu item would duplicate the column header beside it.

Slice 6: System Setup has the settings search at the top (the existing
search with a `page` layout); a query replaces the section list with results.
The Today composer keeps its unsent goal per workspace in `sessionStorage`
(`useTodayDraft`), matching how task chat drafts already survive navigation,
so closing System Setup returns to Today with the text (AC-004.6). Checked
live at both widths.

The agent login terminal already opens from each agent's card on the Agents
page (`AgentLoginDialog`), which System Setup lists under Agents and
credentials, so it needed no move. The host shell dialog that shares its
terminal component is deleted with the workbench (WO05).

Verification gap: the E2E specs for this work order (`system-setup`,
`mobile-system-setup`, `in-place-config`, `mobile-in-place-config`,
`workspace-defaults`) have not run locally because the local git lacks
`init -b`; CI runs them first.
