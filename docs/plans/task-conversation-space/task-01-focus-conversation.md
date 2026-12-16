---
id: task-01-focus-conversation
title: Separate task details and collapse recent changes
status: pending
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-003
  - REQ-TASKS-COMMAND-CENTER-004
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-001.3
  - AC-TASKS-COMMAND-CENTER-001.4
  - AC-TASKS-COMMAND-CENTER-001.5
  - AC-TASKS-COMMAND-CENTER-003.1
  - AC-TASKS-COMMAND-CENTER-003.2
  - AC-TASKS-COMMAND-CENTER-004.9
---

# Separate task details and collapse recent changes

## Summary

Open the transcript first. Reuse the current task metadata, stage actions
and recent changes without reserving their expanded height.

## In scope

Test long titles, long edited descriptions, three receipts, no receipts
and receipt arrival while typing. Retain stage editing, title editing,
task picking, PR/MR and branch destinations, access checks and errors.
Use accessible view controls, aria-expanded and a bounded scroll area.
Keep receipt state scoped to the current session and independent of holds.

## Out of scope

No new APIs, workflow transitions, history limits, permissions, deployment
or changes to the independent Today fix.

## Acceptance

1. UI-01 opens Conversation with one compact bar. Details replaces the
   body and returns to the same scroll anchor, live turn, draft and files.
2. UI-02 starts folded in Task Thread and Assistant. Show the number of
   displayed receipts. New entries preserve the chosen disclosure state.
   Expanding exposes details, Undo, undone state and conflict feedback.
3. Desktop and phone keep decisions actionable in either view, restore
   focus and avoid horizontal overflow. Verify a short viewport and long text.

## ASCII UI preview

UI-01. Desktop task (003.1-2, 004.9). Switch in place within one compact
bar. Only the selected view occupies the body.

```text
[<] Task title                [Conversation* | Details] [Session] [...]
[Open decision if present                         Confirm | Cancel]
[> Recent changes (3)]
[Messages and verification cards                                  ]
[Draft                                                       Send]

[<] Task title                [Conversation | Details*] [Session] [...]
[Open decision if present                         Confirm | Cancel]
[Outcome and summary] [Description]
[Workflow stages and controls]
[Project, repository, branch, PR/MR links when available]
```

UI-02. Phone and shared Assistant receipts (001.3-5, 003.1). Use a
compact title and one view switch on phones. Offer secondary actions
through the existing menu. Keep touch controls at least 44px.

```text
[<] Title... [Details] [...]
[> Recent changes (3)]
[Conversation]
[Draft             Send]

[v Recent changes (3)]
[Updated task       Undo]
[Added stage      Undone]
[Moved stage        Undo]
[Conflict explanation]
```

Labels and spacing are illustrative. On phones Details fills the same
body and offers Conversation to return. A closed disclosure occupies
one row even after updates. No receipts take no space. Keep confirmations
outside the disclosure and visible on both views. Preserve keyboard focus,
safe areas and both themes. Long values wrap inside the expanded region.

## Files likely touched

Under apps/web inspect components/task-thread/{task-thread,task-thread-header,
task-thread-title,task-thread-code-host}.tsx, components/quick-chat/{change-receipts,
quick-chat-content}.tsx, src/locales and e2e/tests. Align DESIGN.md and
docs/public/today-and-task-thread.md with the implemented interaction.

## Dependencies

Reuse useTaskThreadSession, useLiveTask, useConversationReceipts and
the session change store. No preceding work order.

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test task-thread change-receipt workspace-changes quick-chat)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome --project=auth 'tests/(task-thread|today|in-place-config)/|tests/auth/(assistant-actor|change-history-roles).spec.ts|tests/settings/config-management.spec.ts|tests/gitlab/gitlab-mr-creation.spec.ts')
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
node scripts/validate-public-docs.mjs
git diff --check
```

## Results

Pending.
