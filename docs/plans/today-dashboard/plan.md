---
created: 2026-12-16
status: implemented
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
legacy_specs: []
---

# Today dashboard and on-demand Assistant

## Overview

Replace the inline destination delivered in [Today conversation](../today-conversation/plan.md).
Keep the [transcript styling](../assistant-timeline/plan.md) and integrate
[resolved confirmation dismissal](../assistant-confirmation-dismissal/plan.md)
in the same implementation wave. The [task requirements](../../specs/tasks/requirements/ai-native-command-center.md)
and [system design](../../specs/tasks/system-design/ai-native-command-center.md)
own dashboard decisions and assistant placement.

## Scope

### In scope

Dashboard, pending actions, default Automations navigation, split and full
assistant presentation, phone sheet, drafts and accessible focus.

### Out of scope

Changing automation execution, authorization, task chat, coordinator sizing,
data storage, deployment or introducing a separate assistant route.

## Technical approach

Use one vertical work order. Decouple Today from the QuickChatProvider
portal before rendering counts from existing task and automation sources.
Preserve the DSH transcript and explicit saved navigation choices. Move
empty starters into setup and keep the setup draft through dismissal.
The host owns panel size, allowing the same session view to survive size
and viewport changes. No new API, database, feature flag or dependency.

## ASCII UI preview

UI-01 Desktop Today, before and after (002.1-3, 002.6, 002.9, 002.13-14, 004.4)

```text
Before    Today > activity > transcript > composer

After     Today                   [History] [Defaults] [Assistant]
          [Needs you 2] [Running 2] [Done 24h 3] [Failed automations 1]
          Needs you                     Automations       [All >]
          Delete workflow?              Nightly failed    [View >]
          [Cancel] [Confirm]            Daily digest OK
          Choose release audience       Completed in 24h
          [Internal] [Canary]           Login fix          [Open >]
          Running                       [Show earlier]
```

UI-02 Desktop split and full (001.6, 001.8-9, 002.4-8, 002.10-11, 002.14)

```text
[Today, narrower    ] | [Assistant] [Maximize] [Close]
[Needs you 2        ] | [Same conversation           ]
[Review in Assistant] | [Cancel] [Confirm]
[Running            ] | [Draft                 Send ]

[Assistant                                Restore   Close]
[Same conversation, scroll and pending request           ]
[Draft                                              Send]
```

UI-03 Phone and recovery (002.1-3, 002.10-14, 005.2-7)

```text
[Today   Assistant]   [Today behind sheet]   [Assistant  Restore X]
[Needs 2] [Run 2]    [                  ]   [Current conversation]
[24h 3] [Failed 1]   [Assistant Expand X]   [Decision or retry   ]
[Confirm | Cancel]   [Current thread    ]   [Draft           Send]
[Running         ]   [Draft         Send]   [Keyboard            ]
[Runs error Retry]
```

Sample counts and wording are illustrative. Keep decisions first, retain
the dashboard behind the assistant and remove resolved controls without
a gap. Show a quiet state with task and automation setup links when empty.
Use skeletons for pending reads and a section retry on error. Keep 44px
touch controls, reduced motion, keyboard focus and both themes.

## Tests

Under apps/web, extend lib/today-inbox/group-today-tasks.test.ts and
merge-needs-you.test.ts for running, completion windows and deduplication
(002.1-3, .9, .14). Extend components/assistant/assistant-panel-host.test.tsx
and use-assistant-panel-width.test.ts for split, maximize, restore, close
and owner handoff (002.7, .11-12). Check default and custom layouts (004.4)
and failed latest-run counts including zero, no runs and retries (002.13).

## E2E tests

Use chromium and mobile-chrome with matching files in e2e/tests.
UI-01 and UI-03 use today/today-inbox.spec.ts, mobile-today-inbox.spec.ts
and decision-flow.spec.ts. UI-02 and UI-03 use today/home-conversation.spec.ts,
goal-task.spec.ts and plugin-approval.spec.ts. Check custom navigation and
copilot in settings/sidebar-customization.spec.ts and coordinator/copilot.spec.ts.
Verify no duplicate approval, missing card, extra send or route reset.

## Work orders

- [x] [Task 01: Separate Today and Assistant](task-01-separate-today.md)

## Verification results

Today now shows workspace activity and decision controls. Assistant uses
one resizable panel with a phone sheet and full-screen mode. The default
desktop layout exposes Automations and retains saved choices.

The web checks passed locally with 444 tests, type checking, lint and
localization validation. The host suite passed 105 Chromium, mobile Chrome
and authentication cases. Six targeted cases passed on a follow-up build,
including mobile viewport and swipe simulation, decision recovery and
latest-run counts. Two final visual checks used Chinese fixtures on desktop
and phone. The host reused backend binaries after a source diff
check. No deployment was performed.

## Risks

Hidden holds, duplicate decisions, viewport remounts and outdated inline
selectors. The launcher must retain selection without opening on page load.
