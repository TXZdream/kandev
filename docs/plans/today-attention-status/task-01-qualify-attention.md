---
id: task-01-qualify-attention
title: Qualify Today attention status
status: done
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-002
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-002.2
  - AC-TASKS-COMMAND-CENTER-002.6
  - AC-TASKS-COMMAND-CENTER-002.15
---

# Qualify Today attention status

## Summary

Reproduce the idle warning with the Inbox disabled. Keep available
decisions visible independently of provider health.

## In scope

Extend existing selector and Today tests before changing presentation.
Use the active workspace and feature scope for both counts and rows.
Keep disabled controls absent and retain genuine retry and paging paths.

## Out of scope

No changes to provider authentication, flag defaults, backend or deployment.

## Acceptance

1. Disabled Inbox contributes no rows, warning, retry, or stale count.
   Holds, failures and blocked tasks remain actionable and counted.
2. Enabled initial reads, failures and partial pages never claim all clear.
   Preserve known rows and distinguish retry from loading.
3. Successful empty reads, including complete unconfigured PR results,
   show one empty message. Switching workspaces clears stale state.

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

## Files likely touched

Under apps/web inspect components/today-inbox/{today-needs-you,today-badge-bridge}.tsx,
app/today/today-inbox-page-client.tsx, lib/needs-you-inbox/attention-count.ts,
components/needs-you-inbox/pr-attention-section.tsx and e2e/tests/today.

## Dependencies

Existing feature selector and Inbox state. No preceding work orders.

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test attention-count today-inbox pr-attention)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/today/|tests/chat/(mobile-)?inbox-pr-attention.spec.ts')
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
git diff --check
```

## Results

The old build reproduced both regressions on desktop and mobile. The
updated web build passed all 62 Today and PR attention E2E cases using
the existing unchanged backend and an isolated temporary directory.
All 67 focused tests, type checking, lint, i18n and documentation checks
passed. No runtime settings changed. Deployment is outside this order.
