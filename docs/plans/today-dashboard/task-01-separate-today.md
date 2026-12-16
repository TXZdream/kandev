---
id: task-01-separate-today
title: Separate Today and Assistant
status: done
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-001.6
  - AC-TASKS-COMMAND-CENTER-001.8
  - AC-TASKS-COMMAND-CENTER-001.9
  - AC-TASKS-COMMAND-CENTER-002.1
  - AC-TASKS-COMMAND-CENTER-002.2
  - AC-TASKS-COMMAND-CENTER-002.3
  - AC-TASKS-COMMAND-CENTER-002.4
  - AC-TASKS-COMMAND-CENTER-002.5
  - AC-TASKS-COMMAND-CENTER-002.6
  - AC-TASKS-COMMAND-CENTER-002.7
  - AC-TASKS-COMMAND-CENTER-002.8
  - AC-TASKS-COMMAND-CENTER-002.9
  - AC-TASKS-COMMAND-CENTER-002.10
  - AC-TASKS-COMMAND-CENTER-002.11
  - AC-TASKS-COMMAND-CENTER-002.12
  - AC-TASKS-COMMAND-CENTER-002.13
  - AC-TASKS-COMMAND-CENTER-002.14
  - AC-TASKS-COMMAND-CENTER-004.4
  - AC-TASKS-COMMAND-CENTER-005.2
  - AC-TASKS-COMMAND-CENTER-005.3
  - AC-TASKS-COMMAND-CENTER-005.4
  - AC-TASKS-COMMAND-CENTER-005.5
  - AC-TASKS-COMMAND-CENTER-005.6
  - AC-TASKS-COMMAND-CENTER-005.7
---

# Separate Today and Assistant

## Summary

Implement the [dashboard and assistant states](plan.md#ascii-ui-preview).
Retain the existing timeline, task agent and setup recovery.

## In scope

1. Adapt Today and Board helpers, then remove inline portal registration.
   Test one send, preserved drafts while resizing, mobile keyboard and reopening.
2. Combine the pending card filter from the [companion order](../assistant-confirmation-dismissal/task-01-remove-resolved-cards.md)
   with visible-owner arbitration. Update both delivery records after validation.
3. Build dashboard summaries and inline actions. Restore default automation
   visibility after Board. Preserve customized layouts and Office eligibility.
   Localize all changed labels. Update DESIGN.md and the public Today guide.

## Out of scope

No runtime or persistence changes, shared panel default changes for other
owners, session deletion, release or deployment.

## Acceptance

1. Navigating to Today alone never opens or creates chat. Counts and rows
   agree, including multiple holds, resolved actions, empty data and failures.
2. The launcher opens one half-width assistant. Maximize and restore preserve
   the route, stream, draft and scroll. Closing releases space and preserves
   the draft. The phone sheet provides equivalent controls.
3. Check keyboard, themes, desktop, phone, workspace isolation, saved layouts
   and accessible decisions. Verify the previous timeline and task chat still work.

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

## Files likely touched

Under apps/web inspect app/today/today-inbox-page-client.tsx,
components/today-inbox, components/assistant/assistant-panel-host.tsx,
components/right-side-panel.tsx, components/quick-chat/{inline-chat,quick-chat-provider,quick-chat-modal,quick-chat-tab-strip}.tsx,
components/assistant-holds/conversation-holds.tsx, lib/sidebar/layout-types.ts,
components/runs/use-automation-summaries.ts, src/locales and e2e/tests/today.
Audit beforeMessages, InlineChatActivity, useLegacyTodayDraft and every
today-conversation selector, including System Setup and phone navigation.
Use existing grouping and history hooks. Avoid duplicating sources.

## Dependencies

Start with the local timeline changes. Implement the companion hold order
in this slice. No separate deployment is needed for that order.

## Parallelism

Sequential.

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test today-inbox today-draft quick-chat assistant-panel sidebar-layout automation-summaries)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome --project=auth 'tests/(today|system-setup)/|tests/(auth/assistant-actor|chat/mobile-quick-chat-entry|layout/mobile-menu-hierarchy|settings/sidebar-customization|coordinator/copilot|automations-sidebar|gitlab/gitlab-mr-creation).spec.ts')
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
node scripts/validate-public-docs.mjs
git diff --check
```

## Results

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
