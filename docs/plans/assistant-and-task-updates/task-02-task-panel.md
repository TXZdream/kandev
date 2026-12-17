---
id: "02-task-panel"
title: "Open task conversations beside the source"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-UI-TASK-NAVIGATION-002
  - REQ-UI-TASK-NAVIGATION-001
acceptance_criteria:
  - AC-UI-TASK-NAVIGATION-002.1
  - AC-UI-TASK-NAVIGATION-002.2
  - AC-UI-TASK-NAVIGATION-002.3
  - AC-UI-TASK-NAVIGATION-002.4
  - AC-UI-TASK-NAVIGATION-002.5
  - AC-UI-TASK-NAVIGATION-002.6
  - AC-UI-TASK-NAVIGATION-001.2
  - AC-UI-TASK-NAVIGATION-001.3
  - AC-UI-TASK-NAVIGATION-001.4
system_design:
  - ../../specs/ui/system-design/task-navigation.md
---

# Open task conversations beside the source

## Summary

Host a single task conversation beside the original view. Connect every ordinary task entry without taking over explicit full-page links.

## Scope and likely files

Use apps/web/components/assistant/assistant-panel-host.tsx, right-side-panel.tsx, task-thread/task-thread.tsx and kanban-with-preview.tsx. Adapt app/tasks/tasks-page-client.tsx, components/task/task-session-sidebar.tsx, components/today-inbox/today-task-row.tsx and board activation. Reuse existing data loaders and guard draft and session ownership. Keep board-specific URL, menu and stage behavior.

## Out of scope

No replacement of Office task editors, global link interception, duplicate preview, embedded IDE or execution policy change.

## Acceptance and tests

1. Extend assistant-panel-host.test.tsx for exclusive ownership, stale target rejection, draft survival and resize. Preserve explicit ID selection and connection identity.
2. In new task-panel.spec.ts and mobile-task-panel.spec.ts under e2e/tests/task exercise all four sources, Back, Escape, maximize, links, task changes, unmount, scroll retention, Details and failed loads.
3. Keep board stage actions, copy URL, touch gestures and Today inline approvals usable. Verify no automatic extra prompt or duplicate composer.

## ASCII UI preview

[Combined preview](plan.md#ascii-ui-preview)

### UI-02. Selecting a task from Tasks, sidebar, Today or board

```text
Desktop: before /t/id took the full view
After
Tasks [Search] [Filter]  | Build       [Expand] [x]
> Build                  | [Conversation] Details
  Tests                  | Reply and decisions
  Deploy                 | [Message]        [Send]

Phone
Tasks [Filter]
> Build
---------- handle ----------
Build           [Expand] [x]
[Conversation] Details
Reply and decisions
[Message]             [Send]
```

Keep the source mounted and independently scrollable. The task pane owns one scroll area,
a fixed header and a reachable composer. A narrow desktop uses the right edge. Phone opens
part-height, allows drag or expansion and respects the keyboard. Loading, retry or unavailable
content replaces the task body only. Disable send until identity matches.

Coverage: AC-UI-TASK-NAVIGATION-002.1 through .6, AC-UI-TASK-NAVIGATION-001.2 through .4. See the work order for exact cases.

## Verification

Run from repository root. Extend existing cases first and run changed cases before production edits.

```bash
set -e
(cd apps/web && pnpm exec vitest run components/assistant/assistant-panel-host.test.tsx app/tasks/tasks-list-view.test.tsx components/assistant/use-assistant-panel-width.test.ts)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/task/(mobile-)?task-panel.spec.ts|tests/kanban/preview-(copy-task-url|workflow-step-navigation).spec.ts|tests/today/decision-flow.spec.ts')
```

## Dependencies

None.

## Risks

Two independent panel owners could mount duplicate sessions. Move existing preview ownership before adding launch paths.

## Results

Implemented the shared panel and mobile sheet. Chromium verified list switching, Back, Forward, Escape, Details, sidebar and Board. Mobile Chrome verified sheet expansion and dismissal. The existing desktop Board preview retains its workflow actions when enabled.
