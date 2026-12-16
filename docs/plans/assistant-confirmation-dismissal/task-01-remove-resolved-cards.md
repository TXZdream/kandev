---
id: task-01-remove-resolved-cards
title: Remove resolved cards
status: done
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-001.6
  - AC-TASKS-COMMAND-CENTER-001.8
  - AC-TASKS-COMMAND-CENTER-001.9
---

# Remove resolved cards

## Summary

Implement the [plan](plan.md#ascii-ui-preview) using current workspace
and session identity. Check remote events as well as local responses.

## In scope

Filter the decision strip and test the empty state.

## Out of scope

No permission, history, undo, or deployment changes.

## Acceptance

1. Only pending decisions retain space. Remove the empty container immediately.
2. Preserve sibling decisions, retryable errors and terminal failure feedback.
3. Verify one execution and retained history after navigating back.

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

## Files likely touched

Under apps/web, components/assistant-holds/conversation-holds.tsx,
components/quick-chat/quick-chat-content.tsx and the Today specs below.

## Dependencies

None. Sequential.

## Verification

```bash
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/today/(goal-task|plugin-approval|decision-flow).spec.ts')
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
git diff --check
```

## Results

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
