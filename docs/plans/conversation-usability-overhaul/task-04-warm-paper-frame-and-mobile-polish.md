---
id: task-04-warm-paper-frame-and-mobile-polish
title: Unify warm-paper conversation frame, typography/contrast, and mobile sheet ergonomics
status: pending
wave: 3
depends_on:
  - task-01-task-thread-details-and-receipts
  - task-02-today-direct-goal-and-strip
  - task-03-slim-composer-and-message-rows
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-005
  - REQ-UI-ASSISTANT-TIMELINE-001
  - REQ-UI-ASSISTANT-TIMELINE-002
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
  - ../../specs/ui/system-design/assistant-timeline.md
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-005.1
  - AC-TASKS-COMMAND-CENTER-005.3
  - AC-TASKS-COMMAND-CENTER-005.4
  - AC-TASKS-COMMAND-CENTER-005.5
  - AC-TASKS-COMMAND-CENTER-005.7
  - AC-UI-ASSISTANT-TIMELINE-001.1
  - AC-UI-ASSISTANT-TIMELINE-001.6
  - AC-UI-ASSISTANT-TIMELINE-002.3
---

# Unify warm-paper conversation frame, typography/contrast, and mobile sheet ergonomics

## Summary

Eliminate the visual seam between the warm-paper transcript and its surrounding
chrome, remove legacy Tailwind accent soup, restore brand typography and 72ch
reading width, fix contrast and coarse-pointer breakpoint gaps across
conversation chrome, add an explicit drag handle to the phone Assistant sheet,
and bring `DESIGN.md` and public docs in line with the finished UI.

## In scope

- **Unified warm-paper conversation frame**: promote the warm-paper semantic
  variables (`--paper`, `--ink`, `--umber`, `--guide`, `--prompt`, `--done`,
  `--thought` for light `#f6f1e7` and dark `#201f1c`) to a shared conversation
  surface class wrapping `TaskThread` (header, pinned area, transcript,
  composer) and `QuickChatModal` (tab strip, frame, transcript, composer), and
  align `AnchoredLastPromptBar` to the exact same `.prompt-bubble` token when
  enabled.
- **Purge legacy Tailwind accent borders & low-contrast tokens**: remove raw
  `violet`, `sky`, `orange`, `amber`, `yellow`, `slate-400`, and `blue-400`
  overrides from `ChatInputBody`, `ChatInputToolbarPrimitives`,
  `ClarificationPanelSection`, `ChatMessage`, `AgentMessageContent`, and
  `TaskThreadOutcome`; use semantic `--slip-question`, `--slip-ready`,
  `--stamp`, `--ink-rule`, `--done`, and `--destructive` tokens that meet WCAG
  AA in both light and dark modes (replacing `text-muted-foreground/60` at
  `10px` and `text-slate-400`/`text-blue-400` on paper).
- **Typography & reading measure**: inherit `--font-sans` (`Schibsted Grotesk`)
  inside `.markdown-body` (removing the `-apple-system` override in
  `globals.css`) and `AppStatusBar` (removing `--font-geist-sans`); apply
  `max-w-[72ch]` to conversational prose in `AgentMessageContent` so fullscreen
  Assistant replies stay scannable; restrict `font-mono` to branch, commit, and
  PR identifiers.
- **Mobile sheet & breakpoint polish**: add an explicit top drag handle to the
  phone Assistant sheet for vertical expand/restore and remove vertical swipe
  interception from `QuickChatTabStrip` (`touch-pan-x` tabs scroll cleanly);
  unify `max-md` (`<768px`) and `pointer-coarse` 44px touch sizing across
  `QuickChatTabStrip`, `QuickChatTabItem`, `TaskTopBarActionsMenu`, and the
  mobile Radix menu rule in `globals.css` (closing the `640–767px` dead zone).
- **Documentation sync**: update `DESIGN.md`,
  `apps/web/.impeccable/surfaces/src-kanban-route-tsx.md`, and
  `docs/public/today-and-task-thread.md` to document the warm-paper
  conversation frame, direct Today Goal Composer, slim composer bar, and
  `Conversation | Details` split.

## Out of scope

New features, backend changes, or altering non-conversation routes (Board,
Automations, System Setup).

## Acceptance

1. In both light and dark themes, Task Thread and Assistant render one
   continuous warm-paper frame across header/tab strip, transcript, optional
   anchored prompt strip, and composer with zero raw Tailwind accent borders
   and WCAG AA text/badge contrast.
2. Conversational prose inherits `Schibsted Grotesk` (`--font-sans`) and stays
   within `72ch` even in fullscreen Assistant; monospace is restricted to
   branch, commit, and PR identifiers.
3. On phones (`390px`) and `640–767px` / `pointer-coarse` viewports, Assistant
   resizes via its explicit top drag handle without fighting horizontal tab
   scrolling, and all header, tab, message, and menu controls measure `>=44px`
   with zero horizontal document overflow.

## ASCII UI preview

See `UI-01` and `UI-02` in [plan.md](plan.md#ascii-ui-preview).

```text
Phone Assistant Sheet header (warm paper throughout):
+----------------------------------+
|              ======              | <- explicit vertical drag handle
| [Chat 1] [Chat 2] [+]  [Max] [X] | <- horizontal tab scroll only, >=44px
+----------------------------------+
|  Warm-paper transcript (<=72ch)  |
|  Warm-paper composer (4 ctrls)   |
+----------------------------------+
```

## Likely files

- `apps/web/app/globals.css`
- `apps/web/components/task/chat/assistant-timeline.css`
- `apps/web/components/task-thread/task-thread.tsx`
- `apps/web/components/task-thread/task-thread-header.tsx`
- `apps/web/components/task-thread/task-thread-outcome.tsx`
- `apps/web/components/task/chat/chat-input-body.tsx`
- `apps/web/components/task/chat/chat-input-toolbar-primitives.tsx`
- `apps/web/components/task/chat/clarification-panel-section.tsx`
- `apps/web/components/task/chat/anchored-last-prompt-bar.tsx`
- `apps/web/components/task/chat/messages/chat-message.tsx`
- `apps/web/components/task/chat/messages/agent-message-content.tsx`
- `apps/web/components/quick-chat/quick-chat-modal.tsx`
- `apps/web/components/quick-chat/quick-chat-tab-strip.tsx`
- `apps/web/components/quick-chat/quick-chat-tab-item.tsx`
- `apps/web/components/task/task-actions-menu-trigger.tsx`
- `apps/web/components/app-status-bar/app-status-bar.tsx`
- `DESIGN.md`
- `apps/web/.impeccable/surfaces/src-kanban-route-tsx.md`
- `docs/public/today-and-task-thread.md`

## Dependencies

Depends on `task-01-task-thread-details-and-receipts`,
`task-02-today-direct-goal-and-strip`, and
`task-03-slim-composer-and-message-rows`.

## Verification

```bash
(cd apps && pnpm --filter @kandev/web test quick-chat-tab-strip task-thread message-actions confirmation-card)
(cd apps && pnpm --filter @kandev/web typecheck && pnpm --filter @kandev/web lint && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/(task-thread|today|chat)/')
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
node scripts/validate-public-docs.mjs
git diff --check
```

## Results

Pending.
