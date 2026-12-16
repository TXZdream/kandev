---
id: task-01-present-rounds
title: Present assistant rounds
status: done
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-UI-ASSISTANT-TIMELINE-001
acceptance_criteria:
  - AC-UI-ASSISTANT-TIMELINE-001.1
  - AC-UI-ASSISTANT-TIMELINE-001.2
  - AC-UI-ASSISTANT-TIMELINE-001.3
  - AC-UI-ASSISTANT-TIMELINE-001.4
  - AC-UI-ASSISTANT-TIMELINE-001.5
  - AC-UI-ASSISTANT-TIMELINE-001.6
system_design:
  - ../../specs/ui/system-design/assistant-timeline.md
---

# Task 01: Present assistant rounds

## Summary

Implement the [combined preview](plan.md#ascii-ui-preview) in the shared chat
renderer. Keep the original message stream and existing action controls.

## In scope

Extend existing tests first. Apply the hierarchy in the three destinations.
Use scoped theme tokens and translate new labels in every supported locale.
Exercise desktop, narrow side panel, phone and keyboard navigation.

## Out of scope

No backend, stored data, shell-wide palette, composer or deployment changes.

## Acceptance

1. One prompt, one round heading when applicable and the actual answer appear
   in order. No invented phase, number, metric, reasoning or cancellation.
2. Independent expansion, repeated tools, streaming, permissions, errors,
   stop and recovery preserve identity, scroll position, focus and drafts.
3. Compare the rendered views in light and dark at 360px, 768px, desktop
   and narrow panel width. Check long localized text, 44px touch targets,
   no horizontal overflow, keyboard operation and reduced motion.

## ASCII UI preview

### UI-01 Desktop, inspected round and stopped work

```text
                         [ Review the release notes ]
Round 1                                 3 sources
--------------------------------------------------
(v) Read project context                      2s v
 |  Thinking      . Check scope                  >
 |  Read file     . CHANGELOG.md              1s >
 |  Read file     . README.md                 1s >
             Stopped by user
Workspace assistant
I reviewed the notes through the last release.
```

### UI-02 Phone or narrow panel, working and waiting

```text
           [ Review the notes ]
Round 1               3 sources
-------------------------------
(o) Reading files             v
 |  Read file              1s >
 |  release-notes.md
[ Allow access?  Deny | Allow ]
[ Existing composer      Send ]
```

### UI-03 Either width, alternate states

```text
(+) Review files    3 steps   >    folded
(!) Read failed       Retry        if available
Assistant                          plain exchange
Here is the summary.
```

Labels and values illustrate real data shapes. Keep the right bubble,
thin rule, open guide, unboxed answer and visible decisions. The phase
and each detail toggle independently. A plain exchange skips the timeline.
UI-01 covers .1 to .4, UI-02 covers .3 to .6 and UI-03 covers .2 to .5.

## Verification

From repository root after implementation.

```bash
(cd apps && pnpm --filter @kandev/web test message-list-shared turn-group-message thinking-message user-message-body)
(cd apps && pnpm --filter @kandev/web typecheck)
(cd apps && pnpm --filter @kandev/web lint)
(cd apps && pnpm --filter @kandev/web i18n:check)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/today/(home-conversation|decision-flow).spec.ts|tests/chat/((mobile-)?(unread-divider|tool-execute-output)|mobile-repeated-tool-activity).spec.ts')
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
git diff --check
```

## Files likely touched

Under apps/web, inspect hooks/use-processed-messages.ts,
components/quick-chat/quick-chat-content.tsx, components/task/chat/message-list-{native,shared}.tsx,
components/task/chat/messages/{chat-message,turn-group-message,thinking-message,expandable-row}.tsx,
src/locales and the [planned tests](plan.md#tests).

## Dependencies

None.

## Risks

Avoid nested buttons, accidental expansion on each chunk and duplicating a
terminal notice. Compare the actual rendering with each numbered view.

## Parallelism

Sequential.

## Inputs

[Requirements](../../specs/ui/requirements/assistant-timeline.md),
[system design](../../specs/ui/system-design/assistant-timeline.md) and
the existing mobile repeated-tool case.

## Results

Implemented on 2026-12-16. The shared transcript renders a warm surface,
prompt bubble, agent label, round heading and independent step disclosures.
The round counts distinct paths in successful read events. Time labels
require supplied durations. Existing terminal messages retain their wording.
The mobile thinking preview stays on one line and opens the full text.

- Web type checking, lint, locale validation and the E2E build passed.
- 381 tests passed in 25 files, including the new split-turn case in
  `turn-group-message.test.tsx` and existing permission, rendering and scroll tests.
- 33 host cases passed across Chromium and mobile Chrome for conversation,
  decisions, unread positioning, repeated steps and command output.
- After the preview and permission refinements, 25 host cases passed for
  Home, mobile Markdown, automatic and interactive permissions, tool completion,
  cancellation and repeated tools. The two runs overlap.
- Two additional checks with Chinese sample data passed on desktop and phone,
  including opening the same conversation in the Board panel. Inspected light
  and dark layouts and verified containment at 360, 768 and 1280 pixels.
- The host runs used a fresh web build and existing backend binaries with
  `--no-build` and `KANDEV_E2E_SKIP_FRESHNESS=1`. Locale generation touched
  backend timestamps. A Git comparison verified identical backend sources
  against the build revision before reuse. No deployment was performed.
