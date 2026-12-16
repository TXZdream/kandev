---
id: task-03-slim-composer-and-message-rows
title: Distill composer toolbar, dissolve ChatStatusBar, and clean message rows
status: pending
wave: 2
depends_on:
  - task-01-task-thread-details-and-receipts
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-005
  - REQ-UI-ASSISTANT-TIMELINE-001
  - REQ-UI-ASSISTANT-TIMELINE-002
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
  - ../../specs/ui/system-design/assistant-timeline.md
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-005.3
  - AC-TASKS-COMMAND-CENTER-005.5
  - AC-UI-ASSISTANT-TIMELINE-001.1
  - AC-UI-ASSISTANT-TIMELINE-001.6
  - AC-UI-ASSISTANT-TIMELINE-002.1
  - AC-UI-ASSISTANT-TIMELINE-002.2
---

# Distill composer toolbar, dissolve ChatStatusBar, and clean message rows

## Summary

Eliminate the lower-half and per-message clutter that still squeezes
conversations: dissolve the 14-slot `ChatStatusBar`, distill desktop and mobile
composer toolbars to at most four visible controls (`Attach`, `Model`,
`Options` popover/drawer, `Send`/`Stop`), default-off and slim
`AnchoredLastPromptBar`, clean `MessageActions` to `Copy` + timestamp + `More`,
suppress repeated agent author headings, surface turn-cancel errors, and fix
missing accessible button semantics.

## In scope

- **Dissolve `ChatStatusBar`**: remove duplicated `PRStatusChip`/`MRStatusChip`
  (`ComposerCIStatus`), `TaskDependencyChip`, `AutopilotChatChip`,
  `TaskGraphButton`, `OpenInThreadsButton`, `ShareButton`,
  `AutoScrollToggleButton`, `ScrollToStartButton`, `ScrollToLastPromptButton`,
  and `ConversationUsageDisplay` from above the composer (task-level items live
  in Task `Details` from Task 01 or header overflow). Keep above the composer
  only active transient conversation pills (max 1 to 2: queued messages, active
  todo progress, or one idle next-stage CTA). Float `JumpToLatestButton` at the
  bottom-right of the transcript only when scrolled away from the bottom.
- **Distill `ChatInputToolbar` (desktop & mobile)**: expose at most 4 default
  controls — `Attach`, `Model` selector, one `Options` trigger, and
  `Send`/`Stop`. Clicking `Options` opens a `Popover` on desktop and an inset
  bottom `Drawer` on phones containing `Mode`, `Plan` (when available), `MCP`,
  `Context (@)`, `Enhance prompt`, `Reset context`, and one unified `Usage`
  summary (merging context window % and turn/session cost, removing the second
  adjacent usage icon). Remove the horizontally scrolling mobile toolbar strip
  and fade mask.
- **Slim `AnchoredLastPromptBar`**: default `showAnchoredPromptBar` to `false`;
  when opted in via settings, render a single-line compact strip without a
  second `ScrollToLastPromptButton` (`data-testid` uniqueness preserved).
- **Clean message rows**: reduce `MessageActions` to `Copy`, compact relative
  timestamp, and a `More (...)` menu housing `Favorite`, `Show raw text`,
  `Message details`, `Fork conversation`, and model/duration info, with `>=44px`
  touch targets on `<768px` and `pointer-coarse`. Suppress consecutive identical
  `TimelineAuthor` headers when adjacent replies share the same agent.
- **Accessibility & feedback**: add unconditional `aria-label` to
  `PlanToggleButton` and desktop `SendSubmitButton`; replace `ExpandableRow`
  `ClassicRow`'s clickable `<div>` with a semantic `<button aria-expanded>`;
  show an error toast when `handleCancelTurn` fails.

## Out of scope

Warm-paper CSS token unification across headers/composers, `.markdown-body`
font/72ch updates, and phone Assistant drag handle (Task 04).

## Acceptance

1. Both Task Thread and Assistant composers render at most 4 default toolbar
   controls (`Attach`, `Model`, `Options`, `Send`/`Stop`) on desktop and phones
   with zero horizontal toolbar scrolling; all secondary tools and unified
   usage remain reachable inside `Options` (`Popover` on desktop, `Drawer` on
   phones).
2. `ChatStatusBar` renders no task-level metadata duplicates (zero PR/MR chips,
   zero duplicate usage meters, zero duplicate scroll-to-last-prompt buttons),
   showing only transient active pills while `JumpToLatestButton` floats when
   scrolled up.
3. Message rows expose only `Copy`, timestamp, and `More` with `>=44px` coarse
   touch targets; consecutive same-agent replies omit duplicate author labels;
   `PlanToggleButton`, desktop `SendSubmitButton`, and `ExpandableRow` pass
   keyboard/name checks; and `handleCancelTurn` failure triggers a visible
   error toast.

## ASCII UI preview

See `UI-01`, `UI-02`, and `UI-04` in [plan.md](plan.md#ascii-ui-preview).

```text
Composer bar (Desktop & Phone):
| Reply to Claude...                                                |
| [Attach]  [Claude 4.5 v]  [Options v]                    [ Send ] |

Message row:
  I updated the redirect check and verified both login paths.
  [Copy]  2m ago  [...]
```

## Likely files

- `apps/web/components/task/chat/chat-status-bar.tsx`
- `apps/web/components/task/chat/chat-input-area.tsx`
- `apps/web/components/task/chat/chat-input-toolbar.tsx`
- `apps/web/components/task/chat/chat-input-toolbar-desktop.tsx`
- `apps/web/components/task/chat/chat-input-toolbar-mobile.tsx`
- `apps/web/components/task/chat/chat-input-toolbar-primitives.tsx`
- `apps/web/components/task/chat/composer-options-menu.tsx` (new Popover/Drawer)
- `apps/web/components/task/chat/anchored-last-prompt-bar.tsx`
- `apps/web/components/task/chat/transcript-nav-group.tsx`
- `apps/web/components/task/chat/messages/message-actions.tsx`
- `apps/web/components/task/chat/messages/expandable-row.tsx`
- `apps/web/components/task/chat/assistant-timeline.tsx`
- `apps/web/components/task/task-chat-panel.tsx`
- `apps/web/lib/state/slices/settings/defaults.ts`
- `apps/web/src/locales/*/task.json` and `apps/web/src/locales/*/chat.json`

## Dependencies

Depends on `task-01-task-thread-details-and-receipts` (Task `Details` hosts the
relocated PR/MR, dependency, autopilot, task graph, share, and usage views).

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test chat-status-bar chat-input-toolbar message-actions expandable-row anchored-last-prompt-bar turn-group-message)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/task-thread/|tests/chat/|tests/today/home-conversation.spec.ts')
```

## Results

Pending.
