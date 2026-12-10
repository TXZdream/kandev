---
id: task-05-task-thread-and-workbench-removal
title: Task Thread and removal of embedded IDE surfaces
status: pending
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

Not started.
