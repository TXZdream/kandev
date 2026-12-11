---
id: task-05-task-thread-and-workbench-removal
title: Task Thread and removal of embedded IDE surfaces
status: in_progress
wave: 2
depends_on:
  - task-03-visual-world-and-shell
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-003
  - REQ-TASKS-COMMAND-CENTER-005
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-003.1
  - AC-TASKS-COMMAND-CENTER-003.2
  - AC-TASKS-COMMAND-CENTER-003.3
  - AC-TASKS-COMMAND-CENTER-003.4
  - AC-TASKS-COMMAND-CENTER-003.5
  - AC-TASKS-COMMAND-CENTER-003.6
  - AC-TASKS-COMMAND-CENTER-003.7
  - AC-TASKS-COMMAND-CENTER-003.8
  - AC-TASKS-COMMAND-CENTER-005.5
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Work Order 05: Task Thread and removal of embedded IDE surfaces

## Summary

A task opens as one column: outcome header, pinned decisions, the
conversation with evidence cards, composer. Every embedded IDE surface is
deleted from the web app.

## Scope

- `TaskThread` in `apps/web/src/task-detail-route.tsx`; outcome-state mapping;
  tool-call folding per agent turn; evidence cards reuse rich output,
  walkthrough, checks, preview components.
- Legacy query parameters discarded by the route loader.
- Delete Dockview layout, Monaco, file tree, LSP UI, VS Code launcher, xterm
  panels, diff viewers, `DiffWorkerPoolProvider`, IDE preference pages; drop
  unreferenced dependencies.
- Retire workbench E2E specs; add `task-thread.spec.ts`,
  `mobile-task-thread.spec.ts`.

## ASCII UI preview

See [plan.md UI-03](plan.md#ui-03-task-thread-desktop-tid-one-open-decision).

```text
| < Today   Login flow                 [Stage: Build v]     |
| NEEDS YOU  Built email + Google login.   PR #418 ^        |
| ! Support Apple sign-in too?   [Yes] [No] [Reply...]      |
|  thread ... > 14 steps [expand] ... [CHECKS 12 passed]    |
|  [ Message the agent...                            (^) ]  |
```

## Exclusions

- Removing backend `lsp`, `editors`, `terminal`, `quickterminal` packages.

## Implementation acceptance conditions

1. No route mounts any element of the removed surfaces (asserted by E2E DOM
   checks and bundle analysis).
2. A task completes and opens a PR end to end with the workbench removed.
3. `?layout=...&mode=...` URLs open the Task Thread without errors.

## Verification commands

```bash
cd apps && pnpm --filter @kandev/web typecheck
cd apps && pnpm --filter @kandev/web test -- task-thread
cd apps && pnpm --filter @kandev/web e2e -- task-thread.spec.ts mobile-task-thread.spec.ts
```

## Likely files and dependencies

- `apps/web/src/task-detail-route.tsx`, `apps/web/components/task/`
- `apps/web/components/diff/`, `apps/web/app/globals.css` (dockview import)
- `apps/web/package.json`

## Results

Decisions (user, 2026-12-11): CLI-mode sessions keep their agent terminal as
the thread body; the agent sign-in terminal stays and moves into System Setup
while the host shell dialog goes; plugin task panels keep `registerTaskPanel`
and open in a side sheet; code review happens on the pull request. Workbench
code is deleted in the change that turns `features.todayInbox` on by default.

Slice 1: with `features.todayInbox` on, `/t/:id` renders `TaskThread`
(`components/task-thread/`): header with back to Today, outcome state
(`lib/task-thread/outcome-state.ts`), title, PR chip, session picker (once a
session exists), `Panels` menu, task actions, and the workflow stepper; open
holds for the task pinned above the conversation; the existing
`TaskChatPanel` (turn-folded transcript and composer) or, for a CLI-mode
session, `PassthroughToolbar`. `Panels` opens the plan, background work, and
visible plugin task panels in a right sheet (bottom sheet on a phone). Legacy
`layout`, `simple`, and `mode` parameters are ignored. Checked in the dev
server on 1440 and 390 widths, light and dark: no Dockview element, no
horizontal overflow, no page errors, `?layout=plan&mode=agent&simple=1` opens
the thread.

Slice 2: the header shows the one-sentence outcome from the agent's latest
reply. The per-turn changed-files card is a read-only summary when no diff
handler is passed (the thread passes none): file rows are plain rows and the
`Open diff` button is absent, so the thread has no dead controls. Checks stay
in the header PR chip. Not checked live: the dev workspace has no task with a
conversation, and starting a real agent was out of scope.

Slice 3: AC-003.8 for GitHub: when the task uses a GitHub repository and the
GitHub status check finished without a signed-in connection, the header shows
the worktree branch and `Code host unavailable`
(`lib/task-thread/code-host.ts`); local repositories never show it. GitLab
health is not covered. The panel sheet has a touch-sized close button.
`task-thread.spec.ts` and `mobile-task-thread.spec.ts` are written but have
not run locally (`git init -b` is unavailable); CI runs them first.

Remaining: preview URL cards, GitLab for AC-003.8, and the workbench
deletion, which lands with turning `features.todayInbox` on by default.
