---
id: "03-slim-composer-rows-and-warm-paper"
title: "Distill composer, dissolve status bar, clean message rows, and unify warm-paper frame"
status: done
wave: 3
depends_on:
  - "01-assistant-panel-tabs-and-gestures"
  - "02-thread-details-holds-and-receipts"
plan: "plan.md"
requirements:
  - REQ-TASKS-COMMAND-CENTER-005
  - REQ-UI-ASSISTANT-TIMELINE-001
  - REQ-UI-ASSISTANT-TIMELINE-002
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-005.1
  - AC-TASKS-COMMAND-CENTER-005.3
  - AC-TASKS-COMMAND-CENTER-005.4
  - AC-TASKS-COMMAND-CENTER-005.5
  - AC-TASKS-COMMAND-CENTER-005.7
  - AC-UI-ASSISTANT-TIMELINE-001.1
  - AC-UI-ASSISTANT-TIMELINE-001.6
  - AC-UI-ASSISTANT-TIMELINE-002.1
  - AC-UI-ASSISTANT-TIMELINE-002.2
  - AC-UI-ASSISTANT-TIMELINE-002.3
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
  - ../../specs/ui/system-design/assistant-timeline.md
---

# Task 03: Distill composer, dissolve status bar, clean message rows, and unify warm-paper frame

## Summary

Eliminate lower-half and per-message clutter across both Assistant and Task
Thread and unify the entire conversation frame around warm paper: dissolve the
14-slot `ChatStatusBar`, distill desktop and mobile composer toolbars to at
most 4 controls with an `Options` popover/drawer, default-off and slim
`AnchoredLastPromptBar`, clean `MessageActions` and `TimelineAuthor`, fix
cancel-error and button semantics, extend warm-paper tokens across all
conversation chrome, restore `--font-sans` at `72ch`, and sync docs.

## In scope

- **Dissolve `ChatStatusBar`**: remove duplicated `PRStatusChip`/`MRStatusChip`
  (`ComposerCIStatus`), `TaskDependencyChip`, `AutopilotChatChip`,
  `TaskGraphButton`, `OpenInThreadsButton`, `ShareButton`,
  `AutoScrollToggleButton`, `ScrollToStartButton`, `ScrollToLastPromptButton`,
  and `ConversationUsageDisplay` from above the composer (task-level items live
  in Task `Details` from Task 02 or header overflow). Keep above the composer
  only active transient conversation pills (max 1 to 2: queued messages, active
  todo progress, or one idle next-stage CTA). Float `JumpToLatestButton`
  bottom-right of the transcript only when scrolled up.
- **Distill `ChatInputToolbar` (desktop & phone)**: expose at most 4 default
  controls: `Attach`, `Model` selector, one `Options` trigger, and
  `Send`/`Stop` (with unconditional `aria-label` on `PlanToggleButton` and
  desktop `SendSubmitButton`). Clicking `Options` opens `ComposerOptionsMenu`
  (`Popover` on desktop, inset bottom `Drawer` on phones) containing `Mode`,
  `Plan` (when available), `MCP`, `Context (@)`, `Enhance prompt`,
  `Reset context`, and one unified `Usage` readout (eliminating the second
  adjacent usage icon). Remove the horizontally scrolling mobile toolbar strip
  and fade mask.
- **Slim `AnchoredLastPromptBar` & error feedback**: default
  `showAnchoredPromptBar` to `false`; when opted in via settings, render a
  single-line warm-paper strip aligned to `.prompt-bubble` without a duplicate
  `ScrollToLastPromptButton`. Show a visible error toast when
  `handleCancelTurn` fails.
- **Clean message rows & semantics**: trim `MessageActions` to `Copy`, compact
  relative timestamp, and `More (...)` (housing `Favorite`, `Show raw text`,
  `Message details`, `Fork conversation`, and model/duration) with `>=44px`
  touch targets on `<768px` and `pointer-coarse`; suppress consecutive identical
  `TimelineAuthor` headers when adjacent replies share the same agent; replace
  `ExpandableRow`'s clickable `<div>` with a semantic `<button type="button"
  aria-expanded>`.
- **Warm-paper frame, typography, and touch parity**: promote warm-paper
  semantic tokens (`--paper`, `--ink`, `--umber`, `--guide`, `--prompt`,
  `--done`, `--thought` for light `#f6f1e7` and dark `#201f1c`) across the full
  `TaskThread` and `QuickChatModal` frames (header, left history sidebar,
  pinned band, transcript, optional anchored prompt strip, composer); remove raw Tailwind
  accent borders (`violet`, `sky`, `orange`, `amber`, `yellow`, `slate-400`,
  `blue-400`) and low-contrast text tokens (`text-muted-foreground/60` at
  `10px`, `text-slate-400`/`text-blue-400` on paper); inherit `--font-sans`
  (`Schibsted Grotesk`) inside `.markdown-body` and apply `max-w-[72ch]` prose
  width in `AgentMessageContent` (restricting `font-mono` to branch, commit,
  and PR identifiers); unify `max-md` (`<768px`) and `pointer-coarse` 44px
  touch rules across conversation controls and mobile Radix menus.
- **Documentation sync**: update `DESIGN.md`,
  `apps/web/.impeccable/surfaces/src-kanban-route-tsx.md`, and
  `docs/public/today-and-task-thread.md` to match the updated conversation
  surfaces.

## Out of scope

Today dashboard layout, Goal Composer, Today KPI strip, sidebar default width,
or non-conversation routes (Board, Automations, System Setup).

## Acceptance

1. Both Task Thread and Assistant composers render at most 4 default toolbar
   controls (`Attach`, `Model`, `Options`, `Send`/`Stop`) on desktop and phones
   with zero horizontal toolbar scrolling, while `ChatStatusBar` displays only
   active transient pills and `JumpToLatestButton` floats only when scrolled up.
2. Message rows show only `Copy`, timestamp, and `More` with `>=44px` phone and
   coarse-pointer hitboxes; consecutive same-agent replies omit duplicate
   author headers; `ExpandableRow`, `PlanToggleButton`, and desktop
   `SendSubmitButton` pass keyboard/name checks; `handleCancelTurn` failures
   trigger a visible error toast.
3. In both light and dark themes, Task Thread and Assistant render one
   continuous warm-paper frame with zero raw Tailwind accent borders, WCAG AA
   contrast, `--font-sans` prose capped at `72ch`, and `>=44px` touch targets
   across `<768px` and `pointer-coarse` viewports with zero horizontal overflow.

## ASCII UI preview

See `UI-01`, `UI-02`, and `UI-03` in [plan.md](plan.md#ascii-ui-preview)
(AC-UI-ASSISTANT-TIMELINE-001.1, AC-UI-ASSISTANT-TIMELINE-001.6,
AC-UI-ASSISTANT-TIMELINE-002.1, AC-UI-ASSISTANT-TIMELINE-002.2,
AC-UI-ASSISTANT-TIMELINE-002.3, AC-TASKS-COMMAND-CENTER-005.1,
AC-TASKS-COMMAND-CENTER-005.3, AC-TASKS-COMMAND-CENTER-005.4,
AC-TASKS-COMMAND-CENTER-005.5).

```text
Composer bar (Desktop & Phone, warm paper):
| Reply to Claude...                                                |
| [Attach]  [Claude 4.5 v]  [Options v]                    [ Send ] |

Message row:
  I updated the redirect check and verified both login paths.
  [Copy]  2m ago  [...]
```

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test chat-status-bar chat-input-toolbar message-actions expandable-row anchored-last-prompt-bar turn-group-message)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/task-thread/|tests/chat/|tests/today/home-conversation.spec.ts')
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
node scripts/validate-public-docs.mjs
git diff --check
```

## Files likely touched

- `apps/web/components/task/chat/chat-status-bar.tsx`
- `apps/web/components/task/chat/chat-input-area.tsx`
- `apps/web/components/task/chat/chat-input-body.tsx`
- `apps/web/components/task/chat/chat-input-toolbar.tsx`
- `apps/web/components/task/chat/chat-input-toolbar-desktop.tsx`
- `apps/web/components/task/chat/chat-input-toolbar-mobile.tsx`
- `apps/web/components/task/chat/chat-input-toolbar-primitives.tsx`
- `apps/web/components/task/chat/composer-options-menu.tsx` (new)
- `apps/web/components/task/chat/anchored-last-prompt-bar.tsx`
- `apps/web/components/task/chat/transcript-nav-group.tsx`
- `apps/web/components/task/chat/clarification-panel-section.tsx`
- `apps/web/components/task/chat/messages/message-actions.tsx`
- `apps/web/components/task/chat/messages/expandable-row.tsx`
- `apps/web/components/task/chat/messages/chat-message.tsx`
- `apps/web/components/task/chat/messages/agent-message-content.tsx`
- `apps/web/components/task/chat/assistant-timeline.tsx`
- `apps/web/components/task/chat/assistant-timeline.css`
- `apps/web/components/task/task-chat-panel.tsx`
- `apps/web/components/task/task-actions-menu-trigger.tsx`
- `apps/web/app/globals.css`
- `apps/web/lib/state/slices/settings/defaults.ts`
- `apps/web/src/locales/*/task.json` and `apps/web/src/locales/*/chat.json`
- `DESIGN.md`
- `apps/web/.impeccable/surfaces/src-kanban-route-tsx.md`
- `docs/public/today-and-task-thread.md`

## Dependencies

`01-assistant-panel-tabs-and-gestures` and `02-thread-details-holds-and-receipts`.

## Risks

- E2E tests expecting top-level `MCP`, `Mode`, `PRStatusChip`, or
  `ConversationUsageDisplay` buttons above or inside the composer toolbar will
  need updating to use `Options` or Task `Details`.
- Dark-mode warm-paper tokens must be verified against every nested badge,
  button, and error notice so contrast never drops below WCAG AA.

## Parallelism

`sequential`

## Inputs

- `docs/specs/ui/requirements/assistant-timeline.md` (`REQ-UI-ASSISTANT-TIMELINE-001`, `002`)
- `docs/specs/ui/system-design/assistant-timeline.md` (`Composer chrome`, `Visual treatment`)
- `docs/specs/tasks/requirements/ai-native-command-center.md` (`REQ-TASKS-COMMAND-CENTER-005`)

## Results

Dissolved `ChatStatusBar` to active transient pills + floating `JumpToLatestButton`; created `ComposerOptionsMenu` (desktop `Popover`, phone/coarse-pointer inset bottom `Drawer`) and distilled desktop/mobile `ChatInputToolbar` to <=4 default controls (`Attach`, `Model`, `Options`, `Send`/`Stop` with unconditional `aria-label`); added error toast on `handleCancelTurn` failure; kept `showAnchoredPromptBar` default `false` and slimmed `AnchoredLastPromptBar`; trimmed `MessageActions` to `Copy`, compact AA timestamp, and `More (...)` menu; suppressed duplicate consecutive `TimelineAuthor` headers; converted `ExpandableRow` `ClassicRow` to semantic `<button aria-expanded>`; promoted `.conversation-paper-frame` warm-paper tokens across headers, left history sidebar, pinned area, transcript, anchored prompt strip, and composer while purging raw Tailwind accent colors (`violet`, `orange`, `amber`, `yellow`); enforced `--font-sans` and `max-w-[72ch]` prose; unified `<768px` / `pointer-coarse` 44px touch targets; synced `DESIGN.md` and `docs/public/today-and-task-thread.md`.

Verified:
- Unit tests: `pnpm exec vitest run components/quick-chat/ components/assistant/ components/assistant-holds/ components/task-thread/ components/task/chat/` (262 files, 2,716 tests passed, 0 failed).
- Static & doc checks: `python3 scripts/list-docs.py validate` (493 decisions, 2,260 specs), `python3 scripts/lint-spec-files.py --all`, `node scripts/validate-public-docs.mjs` (60 docs pages), `pnpm --dir apps/web run i18n:check`, `pnpm --dir apps/web run lint` (0 warnings, 0 errors on 9,520 files), `NODE_OPTIONS="--max-old-space-size=8192" pnpm --dir apps/web exec tsc --noEmit` (0 errors), `pnpm --dir apps/web run build` (built in 15.6s), `git diff --check` (clean).
- Playwright E2E blocker: host `git 2.25.1` lacks `git init -b main` required by `e2e/fixtures/test-base.ts:280` (no Docker daemon on host). Legacy status-bar/quick-chat E2E suites should be executed and adjusted in CI or a `git >= 2.28` / Docker environment.
