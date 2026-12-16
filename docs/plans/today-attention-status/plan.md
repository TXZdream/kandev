---
created: 2026-12-16
status: implemented
requirements:
  - REQ-TASKS-COMMAND-CENTER-002
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
legacy_specs: []
---

# Today attention status

## Overview

The disabled Inbox controller leaves the PR slice idle with unknown
health. Today renders its warning regardless and independently shows
the empty message for zero rows. Reproduce on Home with needsYouInbox
disabled and no pending tasks. Retry has no controller in that state.

## Scope

Apply the [Today contract](../../specs/tasks/requirements/ai-native-command-center.md)
and [design](../../specs/tasks/system-design/ai-native-command-center.md)
to the summary, rows and badge. Keep [runtime defaults](../../decisions/0007-runtime-feature-flags.md),
provider settings, dedicated Inbox behavior and storage unchanged.

## Technical approach

Test the disabled state first. Share feature-aware inputs for the badge
and dashboard. Separate the PR notice from the list it wraps. Use the
existing completeness and truncation signals for enabled sources.

## ASCII UI preview

UI-01. Today on desktop and phone (002.2, .15). Each line illustrates a
separate state. Keep live actions accessible. Wrap controls on phones
with 44px touch targets. Reuse localized labels and both themes.

```text
Disabled, empty     Needs you      0    Nothing needs you right now.
Disabled, pending   Needs you      1    Review change   [Confirm] [Cancel]
First read          Needs you      ...  Loading
Read failed         Needs you      !    Status incomplete [Retry]
Partial results     Needs you      1+   Review change   [Load more]
Recovered, empty    Needs you      0    Nothing needs you right now.
```

## Tests

Verify disabled, loading, partial, failed, recovered and empty inputs.
Include cached rows from a disabled source alongside a live decision.

## E2E tests

Check UI-01 on desktop and mobile with the feature off and on, including
a retry and a workspace switch. Preserve dedicated Inbox coverage.

## Work orders

- [x] [Task 01](task-01-qualify-attention.md)

## Risks

Gating the entire block could hide unrelated approvals. Treating all
missing connections as empty could hide stale actionable work.

## Verification results

The old build reproduced both regressions on desktop and mobile. The
updated web build passed all 62 Today and PR attention E2E cases using
the existing unchanged backend and an isolated temporary directory.
All 67 focused tests, type checking, lint, i18n and documentation checks
passed. No runtime settings changed. Deployment is outside this order.
