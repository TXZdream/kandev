---
id: task-01-inline-conversation
title: Keep the workspace conversation on Today
status: done
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-001.1
  - AC-TASKS-COMMAND-CENTER-001.3
  - AC-TASKS-COMMAND-CENTER-001.4
  - AC-TASKS-COMMAND-CENTER-001.6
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
  - AC-TASKS-COMMAND-CENTER-004.3
  - AC-TASKS-COMMAND-CENTER-004.6
  - AC-TASKS-COMMAND-CENTER-005.2
  - AC-TASKS-COMMAND-CENTER-005.3
  - AC-TASKS-COMMAND-CENTER-005.4
  - AC-TASKS-COMMAND-CENTER-005.5
  - AC-TASKS-COMMAND-CENTER-005.6
  - AC-TASKS-COMMAND-CENTER-005.7
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Task 01: Keep the workspace conversation on Today

## Summary

Deliver the [plan](plan.md#ascii-ui-preview) as one vertical slice. Compare
both rendered sizes with the preview and record any differences.

## Scope and likely files

1. Extend `apps/web/components/assistant/assistant-panel-host.tsx` and
   `components/quick-chat/{quick-chat-provider,quick-chat-modal}.tsx` under
   the web root. Reuse the existing session content, subscriptions and
   pending creation identity. Separate visible placement from chat selection.
   Home uses normal page focus. Keep modal-only Escape, close and focus
   handling off Home. A switch to Board hides chat until requested.
2. Compose `app/today/today-inbox-page-client.tsx` with `components/today-inbox/`.
   Keep the header, change history and defaults. Use the shared setup draft
   for starters. Check existing unsent Today drafts before retiring
   `use-today-draft.ts`. Never overwrite a nonempty session draft. Remove
   obsolete seed paths only after checking all callers. Preserve attachments
   and recover pending creation before allowing another attempt.
3. Reuse task selectors and row actions, preserve explicit disclosure state
   during updates, and keep focus on the trigger when a row disappears.
   Show counts even while collapsed, except in the empty starter view.
   Use localized buttons with expanded state, accessible names and keyboard
   activation. Test the Task Thread phone pattern at 390px and the 768px
   breakpoint. Update all locales, `DESIGN.md`, the Today direction notes
   and `docs/public/today-and-task-thread.md` with the new interaction.
4. Update `e2e/tests/today/conversation-helpers.ts` and affected callers.
   Return the actual conversation root, replace the second submit and
   eliminate panel-close steps on Home. Inspect auth, task, plugin, settings
   and Board consumers. Keep assertions for the separate Board panel.

## Exclusions

No new chat store, session kind, deployment, feature flag, persistence API,
permissions change or redesign of task conversations.

## Implementation acceptance conditions

1. On desktop and phone one user send produces one opening and a visible
   response on Home. Follow-up stays in that session. Missing prerequisites,
   retries and navigation neither lose drafts nor create duplicate messages.
2. Activity expands independently while preserving the chat. Decisions,
   change receipts, task links and Undo still work. An empty workspace
   offers editable starters. Verify every UI state in the plan matrix.
3. Open a task from a card, return, switch to Board, open its assistant and
   return during streaming. Check one selected workspace session, one Home
   composer and no cross-workspace leakage. Task input remains independent.

## Dependencies and risks

Use existing fixtures and a mock agent. Observe session IDs and submitted
messages to detect duplicates even if the transcript deduplicates them.
Verify explicit new chat and prior chat selection. Avoid a second scroll
region when decisions expand. Compare light and dark modes on both sizes.

## ASCII UI preview

### UI-01: Today at /, current desktop after Send

```text
| Today activity       | Assistant setup  |
|                      | [copied draft]   |
| [empty input] [Send] |           [Send] |
```

### UI-02: Today at /, desktop with an active conversation

```text
| Today | Today                  [History] [Chats] [+ New] |
| Board | [v Needs you 1] [> Done 3] [> Running 2]         |
| Tasks |   Allow deployment?           [Cancel] [Confirm] |
|       | You: Improve sign-in                             |
|       | Assistant: Started work.                         |
|       | [Sign-in task     Running            Open task >]|
| Setup | [Follow up...                             Send] |
```

### UI-03: Today at /, phone during a reply

```text
| [Menu] Today    [Chats] [+] [...] |
| [> Needs you 1] [> Done 3]        |
| [> Running 2]                     |
| You: Improve sign-in              |
| Assistant: Checking the flow...   |
| [Sign-in task        Open task >] |
| [Follow up...             Send]   |
```

### UI-04: Empty workspace and recovery, both sizes

```text
| What would you like to do?      |
| [Connect a repository]          |
| [Set up a workflow]             |
| [Explore an idea]               |
| [Describe your goal      Send]  |

| Activity unavailable    [Retry] |
| Select an agent        [Choose] |
| [Retained draft          Send]  |
```

UI-01 records the current two submissions in `sendFromToday`. UI-02 to
UI-04 require a single main conversation, task disclosures above messages
and one fixed bottom composer. Keep the header fixed. The body scrolls as
one region, including expanded rows. On phones wrap count controls, put
history and settings in overflow, use drawers for choices and clear the
keyboard and safe area. Keep touch targets at least 44px. Counts, copy and
sample decisions are illustrative. Disable blank or pending first sends.

## Verification commands

Run from the repository root after implementation.

```bash
(cd apps && pnpm --filter @kandev/web test today-inbox today-draft quick-chat assistant-panel)
(cd apps && pnpm --filter @kandev/web typecheck)
(cd apps && pnpm --filter @kandev/web lint)
(cd apps && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome --project=auth 'tests/(today|task-thread|in-place-config|system-setup)/|tests/gitlab/gitlab-mr-creation.spec.ts|tests/layout/mobile-menu-hierarchy.spec.ts|tests/settings/config-management.spec.ts|tests/auth/(assistant-actor|change-history-roles).spec.ts|tests/chat/(mobile-)?quick-chat-entry.spec.ts')
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
node scripts/validate-public-docs.mjs
git diff --check
```

## Results

Implemented on 2026-12-16. Home mounts the shared conversation inline
and keeps the existing chat tabs. Phone history and settings remain
direct icon buttons because both fit alongside the menu at phone width.
The shared panel host needs no route logic. Home opts out of its slot.

The targeted web suite passed 385 tests. Type checking, lint, locale
validation, the E2E build, specification checks and public docs passed.
The desktop and phone cases in `today/home-conversation.spec.ts` verified
one creation request, a follow-up in the same session, draft recovery and
an explicit new chat. The desktop case also verified the Board panel.
The starter case in `today/today-inbox.spec.ts` passed with the launcher
shortcut and a round trip to Board. The host run passed 133 tests on freshly
built binaries with `--no-build`, including GitLab MR creation. The four
System Setup tests passed separately after updating the draft selector to
target the inline editor. All 11 mobile menu cases passed, including draft
retention on Home and the separate task assistant dialog. The 12 previously
failing CI cases also passed.
