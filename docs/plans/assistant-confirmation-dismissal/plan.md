---
created: 2026-12-16
status: implemented
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
legacy_specs: []
---

# Release space after assistant decisions

## Overview

Align the conversation strip with Task Thread on desktop and phone under
the [requirements](../../specs/tasks/requirements/ai-native-command-center.md)
and [design](../../specs/tasks/system-design/ai-native-command-center.md).

## Scope

Include Today and the assistant panel and sheet. Exclude backend, undo
receipts, styling changes and deployment.

## Technical approach

Replace the recent-three slice in ConversationHolds with useOpenAssistantHolds.
Return null when empty. Preserve stored records and existing failure feedback.

## ASCII UI preview

UI-01 Desktop, confirmed (.6, .8, .9)

```text
[Messages] [Delete workflow?] [Composer]
                 becomes
[More room for messages     ] [Composer]
```

UI-02 Phone, resolving one of two decisions (.6, .9)

```text
[Messages]   [Messages]
[Action A]   [More    ]
[Action B]   [Action B]
[Composer]   [Composer]
```

Illustrative labels. Preserve vertical order, draft and 44px touch targets.
An unresolved request error retains its controls and feedback.

## Tests

Use browser integration with the existing store and selector.

## E2E tests

Extend today/goal-task.spec.ts and today/plugin-approval.spec.ts on chromium
and mobile-chrome for UI-01 and UI-02. Check pending siblings, confirmation,
cancellation, failed requests and history after navigation.

## Work orders

- [x] [Task 01: Remove resolved cards](task-01-remove-resolved-cards.md)

## Verification results

The conversation strip renders pending actions only. The active assistant
owns its controls while Today retains the count. Tests cover confirmation,
cancellation, a failed cancellation followed by retry, sibling decisions,
receipt retention and reopening the panel.

The web checks passed locally with 444 tests, type checking, lint and
localization validation. The host suite passed 105 Chromium, mobile Chrome
and authentication cases. Six targeted cases passed on a follow-up build,
including mobile viewport and swipe simulation, decision recovery and
latest-run counts. Two final visual checks used Chinese fixtures on desktop
and phone. The host reused backend binaries after a source diff
check. No deployment was performed.

## Risks

Premature dismissal prevents retries. Use authoritative status changes.
