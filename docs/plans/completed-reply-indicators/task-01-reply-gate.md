---
id: "01-reply-gate"
title: "Gate reminders on a completed reply"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-TASKS-TASK-UNREAD-DOT-001
  - REQ-UI-QUICK-CHAT-IDLE-DOT-001
acceptance_criteria:
  - AC-TASKS-TASK-UNREAD-DOT-001.1
  - AC-TASKS-TASK-UNREAD-DOT-001.2
  - AC-TASKS-TASK-UNREAD-DOT-001.3
  - AC-TASKS-TASK-UNREAD-DOT-001.4
  - AC-TASKS-TASK-UNREAD-DOT-001.5
  - AC-TASKS-TASK-UNREAD-DOT-001.6
  - AC-TASKS-TASK-UNREAD-DOT-001.7
  - AC-TASKS-TASK-UNREAD-DOT-001.8
  - AC-TASKS-TASK-UNREAD-DOT-001.9
  - AC-TASKS-TASK-UNREAD-DOT-001.10
  - AC-TASKS-TASK-UNREAD-DOT-001.11
  - AC-TASKS-TASK-UNREAD-DOT-001.13
  - AC-TASKS-TASK-UNREAD-DOT-001.14
  - AC-TASKS-TASK-UNREAD-DOT-001.15
  - AC-TASKS-TASK-UNREAD-DOT-001.16
  - AC-TASKS-TASK-UNREAD-DOT-001.17
  - AC-TASKS-TASK-UNREAD-DOT-001.18
  - AC-TASKS-TASK-UNREAD-DOT-001.19
  - AC-TASKS-TASK-UNREAD-DOT-001.20
  - AC-TASKS-TASK-UNREAD-DOT-001.21
  - AC-TASKS-TASK-UNREAD-DOT-001.22
  - AC-TASKS-TASK-UNREAD-DOT-001.23
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.1
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.2
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.3
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.4
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.5
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.6
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.7
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.8
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.9
system_design:
  - ../../specs/tasks/system-design/task-unread-dot.md
  - ../../specs/ui/system-design/quick-chat-selection.md
---

# Gate reminders on a completed reply

## Summary and scope

Deliver one eligibility rule from agent delivery through the UI. Extend existing
tests first. Preserve the transcript, cursor, action lifecycle and launch priority.
Exclude new channels, alternative settings and notification history.

## Acceptance and tests

1. Exercise message-first, completion-first, interrupted text, failure, tool-only
   turns, duplicate delivery, successful retry and restart. Only an unread final
   answer on a successful turn adds a dot. Replace tests that seed an unlinked
   message with realistic turn fixtures and retain a negative unlinked case.
2. Verify Tasks, sidebar, Today, Board and mobile. State edits and old local
   flags stay quiet. A read, visible session does not light up. Opening Details
   or another session preserves the marker. Existing visibility delay and opt-out work.
3. Verify Assistant from the sidebar, tablet and phone. A spinner alone never
   sets a reminder. An unseen final reply survives other activity, clears on
   viewing and remains third in launch priority. Preserve separate decision and error icons.

## ASCII UI preview

[Full plan preview](plan.md#ascii-ui-preview)

### UI-01. Reply indicators

```text
Desktop list    | Right panel       Phone task switcher
  Build   Run   | Build             Build   Run
* Report  Done  | Streaming...      Report  Done  *
? Review  Input |                   Review  Input ?
! Deploy  Error |                   Deploy  Error !
```

Only * means an unread final answer. Reading Report removes its dot.
Input and error icons keep their own lifetimes. On phones the conversation
opens in the existing sheet. Preserve row height and touch targets.
Localize the accessible name. A hidden or loading transcript consumes nothing.
Covers AC-TASKS-TASK-UNREAD-DOT-001.13 through .17 and .20 through .23,
and AC-UI-QUICK-CHAT-IDLE-DOT-001.3 through .9.

## Verification

```bash
(cd apps/backend && go test -trimpath -tags fts5 ./internal/task/repository/sqlite ./internal/task/statussummary ./internal/task/service -run 'Unread|FinalReply')
(cd apps/web && pnpm exec vitest run lib/state/slices/ui/quick-chat-activity-selectors.test.ts lib/state/slices/ui/quick-chat-unseen.test.ts lib/ws/handlers/turns.test.ts components/task/task-unread-dot-visibility.test.ts components/task/task-switcher-unread-dot.test.tsx && pnpm run i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/task/(mobile-)?task-(unread-dot|panel).spec.ts|tests/chat/(mobile-)?quick-chat-idle-dot.spec.ts')
```

## Files likely touched

- apps/backend/internal/task/statussummary/{unread_predicate,projector_unread,projector}.go and corresponding tests
- apps/backend/internal/task/repository/sqlite/{session_unread_state,agent_delivery_session_state}.go and turn finalization writers
- apps/web/components/task/{task-updates,task-unread-dot}.tsx and apps/web/lib/state/task-update-state.ts
- apps/web/lib/ws/handlers/{turns,quick-chat-unseen}.ts and apps/web/lib/state/slices/ui/quick-chat-activity-selectors.ts
- apps/web/src/locales, apps/web/e2e/tests/{task,chat}, docs/public/{configuration,operations,developer-tools,today-and-task-thread}.md

## Dependencies

None. Implement backend evidence before switching consumers.

## Risks

An idle transition can be cleanup. A raw message may still be streaming.
Ensure the cursor and final answer refer to the same turn before clearing a new result.

## Parallelism

Sequential.

## Results

The successful stream handler records the persisted answer ID in turn metadata.
Both task summary reads and Assistant delivery check this evidence. Status-only
changes, streams and failed resumes do not mark tasks. Mobile users can switch
between sibling sessions in the thread header. See the plan for validation.
