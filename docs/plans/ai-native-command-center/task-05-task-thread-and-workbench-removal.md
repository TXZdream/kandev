---
id: task-05-task-thread-and-workbench-removal
title: Task Thread and removal of embedded IDE surfaces
status: done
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
repositories use the same rule with the GitLab status check, which runs only
for tasks that use GitLab, and the header shows the merge request chip next to
the pull request chip. The panel sheet has a touch-sized close button.
Local Chromium and mobile Chrome passed the Task Thread checks for legacy
links, panel placement, composer access, navigation and phone touch targets.

Removal slices (2026-12-11 to 2026-12-12), after `features.todayInbox`
graduated: the workbench task shell and top bar, including its assignee
control (AC-004.9); Office advanced mode and palette file search (AC-004.10);
Dockview, Monaco, and layout profiles, with CodeMirror for the remaining
script and prompt editors (AC-004.11); Quick Terminal, task user shells, and
the host shell dialog (AC-004.12); the diff viewer, walkthrough overlay, and
file opening in favor of read-only evidence (AC-004.13); editor and
language-server preferences, leaving a Terminal page (AC-004.14). The PR and
MR E2E specs moved to the Thread chips, and specs for removed panels were
dropped. Public docs gained a Today and Task Thread page, and the remaining
panel specifications were deprecated under AC-004.15.

The Thread header now mounts the desktop `chat-top-bar` plugin slot.
Panels dock beside the conversation on desktop and open full-screen on
phones. Linked canvases open their own routes. The obsolete session commands
and VCS dialog modules have been removed.

Standalone HTTP(S) links in agent replies now show the destination host in
a card. Inline links retain their formatting. The renderer does not request
the target. All seven agent reference rendering tests passed. The web store
no longer consumes `savedLayouts` or `agentTabCloseBehavior`. Legacy wire
fields remain in the settings discovery contract for compatibility.

The local run did not publish a live pull request. Final validation of the
end-to-end code-host journey remains open.

Pending clarification forms sit above the transcript in a Task Thread.
Desktop Chromium verified choice submission, resizing, expansion and
restoration. Mobile Chrome verified choice submission, resizing with a
draft and draft retention across task navigation.

Chromium and mobile Chrome checked that a standard task does not mount the
old editor, file tree, terminal or diff surfaces. The desktop run included
legacy layout, panel and mode parameters. A scan of 505 built web assets
found no Dockview, Monaco, VS Code webview or Pierre Diffs package markers.
Local Git pushes against the test server triggered GitHub PR and GitLab MR
association and survived reloads. Separate tests verified ready-to-merge
and merged status. These tests use simulated provider data and do not
verify creating a pull request on a live provider.

A blocked task shows Needs you. All open pull requests and merge requests
contribute to the outcome. A failing pipeline overrides a running session.
The branch link requires a single verified repository and matching origin
tracking information. Unit tests cover both providers, branch encoding,
unpublished branches and mismatched remotes. Chromium verified the blocked
outcome before the task resumed.

The targeted CreatePR and PRCreate tests passed in the agentctl process and
agent handler packages. They exercise provider requests, retries and
association callbacks independently of the browser. No external request
was published during validation.

Chromium followed a task through automatic completion, opened its thread
from the Done column and clicked the external review link in the header
chip. The new tab loaded the expected intercepted GitHub URL and the
thread remained available after closing it. The fixture supplied the PR
association, so this test does not exercise provider creation.

Desktop and mobile Chromium followed a worktree task through a commit,
push and draft creation using the runtime WebSocket action and local
GitLab test provider. The test obtained the MR number from the provider
response and observed automatic association without seeding a task link.
It moved the task into a completion stage, reopened it from Done, reloaded
and followed the MR link in a new tab. The final destination was intercepted.
Touch devices use the stage drawer even when all stage names fit.
This verifies the runtime workflow locally. It does not publish a live MR.

A scan of the built E2E JavaScript and CSS found no Dockview runtime,
Monaco editor or diff worker provider signatures. The two supported
terminal uses remain CLI agent sessions and agent sign-in.
