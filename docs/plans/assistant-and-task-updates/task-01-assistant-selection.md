---
id: "01-assistant-selection"
title: "Open the conversation needing attention"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-UI-QUICK-TERMINAL-003
  - REQ-UI-QUICK-CHAT-IDLE-DOT-001
acceptance_criteria:
  - AC-UI-QUICK-TERMINAL-003.1
  - AC-UI-QUICK-TERMINAL-003.2
  - AC-UI-QUICK-TERMINAL-003.3
  - AC-UI-QUICK-TERMINAL-003.4
  - AC-UI-QUICK-TERMINAL-003.5
  - AC-UI-QUICK-TERMINAL-003.6
  - AC-UI-QUICK-TERMINAL-003.7
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.6
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.7
  - AC-UI-QUICK-CHAT-IDLE-DOT-001.8
system_design:
  - ../../specs/ui/system-design/quick-chat-selection.md
---

# Open the conversation needing attention

## Summary

Unify immediate and delayed ordinary opens. Rank pending decisions, running work and unread results in that order. Keep manual and configuration entry separate. Replace broad completion resets with visible-session acknowledgement.

## Scope and likely files

In apps/web, change hooks/use-quick-chat-launcher.ts, lib/state/slices/ui/quick-chat-{selection,actions,activity-selectors}.ts, lib/ws/handlers/{quick-chat-unseen,turns}.ts and components/quick-chat/quick-chat-history-order.ts and quick-chat-history-row.tsx. Reuse sortQuickChatHistory and existing session-owned pending predicates. Preserve selection revisions across delayed hydration.

## Out of scope

No history reordering, forced selection while open, automatic send or new backend event.

## Acceptance and tests

1. A pending request beats newer running and unread chats. Test ties, missing timestamps, idle-only, deletion and identity changes in quick-chat-selection.test.ts and use-quick-chat-launcher.test.ts.
2. In quick-chat-selection-actions.test.ts and quick-chat-unseen.test.ts cover stale hydration, explicit overrides and two simultaneous unseen results.
3. Exercise ordinary launch, explicit history, setup draft restoration and inactive completion on desktop and phone in the idle-dot suites.

## ASCII UI preview

[Combined preview](plan.md#ascii-ui-preview)

### UI-01. Opening Assistant on desktop and phone

```text
Desktop panel                    Phone sheet
History       | Assistant        ----------- handle ----------
> Build   [?] | Build       [x]  [History] Build   [Expand] [x]
  Tests   [~] | Approve job?     Approve job?
  Notes   [*] | [Allow] [Deny]   [Allow] [Deny]
  Old chat    | [Reply] [Send]   [Reply] [Send]

No activity: New chat | [Draft or empty composer] [Send]
```

Before, a remembered idle conversation could open first. Here Build needs a decision
even if Tests started later. History remains chronological, with the selected result
revealed when history opens. Phone history uses the existing drawer. The transcript
scrolls between fixed title and composer. Only the active result becomes seen.

Coverage: AC-UI-QUICK-TERMINAL-003.1 through .7, AC-UI-QUICK-CHAT-IDLE-DOT-001.6 through .8. See the work order for exact cases.

## Verification

Run from repository root. Extend existing cases first and run changed cases before production edits.

```bash
set -e
(cd apps/web && pnpm exec vitest run hooks/use-quick-chat-launcher.test.ts lib/state/slices/ui/quick-chat-selection.test.ts lib/state/slices/ui/quick-chat-selection-actions.test.ts lib/state/slices/ui/quick-chat-unseen.test.ts components/quick-chat/quick-chat-history-order.test.ts)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/chat/(mobile-)?quick-chat-(idle-dot|opening-composer).spec.ts')
```

## Dependencies

None.

## Risks

Opening currently clears markers before delayed selection. Resolve from the accepted snapshot before consumption.

## Results

Implemented shared launch selection and per-conversation acknowledgement. Focused selection tests passed. Mobile Chrome verified reopening a finished result and reading the original prompt.
