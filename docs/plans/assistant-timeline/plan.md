---
created: 2026-12-16
status: implemented
requirements:
  - REQ-UI-ASSISTANT-TIMELINE-001
system_design:
  - ../../specs/ui/system-design/assistant-timeline.md
legacy_specs: []
---

# Assistant conversation timeline implementation plan

## Overview

Apply the supplied DSH reference to a shared transcript in one vertical
slice. The [requirements](../../specs/ui/requirements/assistant-timeline.md)
and [system design](../../specs/ui/system-design/assistant-timeline.md)
cover the same reading experience on Today, in the assistant and in tasks.

## Scope

### In scope

Prompt, round heading, phase and step disclosures, status and answer.
Retain the [Today layout](../today-conversation/plan.md) and the
[thinking preview](../thinking-message-preview/plan.md).

### Out of scope

No composer redesign, new runtime events, fixed industry metrics, new theme
switch, deployment or changes to task execution.

## Technical approach

Start with the existing ChatMessage, TurnGroupMessage and ExpandableRow in
apps/web/components/task/chat/messages. Reuse groupActivityMessages in
apps/web/hooks/use-processed-messages.ts and the MessageList item boundary.
A single message and several noncontiguous groups can belong to the same
turn. Preserve each message and annotate only the first eligible activity.
Use existing semantic tokens with transcript-local overrides, localized
labels and existing icons. Preserve standalone results and original links.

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

## Tests

IDs use the AC-UI-ASSISTANT-TIMELINE-001 prefix. Extend the nearest cases under apps/web.

| Criteria | File and planned case |
| --- | --- |
| .1, .2 | components/task/chat/messages/turn-group-message.test.tsx, labels only the first activity in each turn and avoids numbering partial history. The Home browser case covers plain replies. |
| .3, .4, .5 | components/task/chat/messages/turn-group-message.test.tsx, preserves detail order and pending permission when activity folds |
| .3, .6 | components/task/chat/messages/thinking-message.test.tsx, keeps a bounded meaningful preview and keyboard disclosure |

## E2E tests

| Criteria and views | Playwright evidence under apps/web/e2e/tests |
| --- | --- |
| .1 to .6, UI-01 to UI-03 | Extend today/home-conversation.spec.ts in chromium and mobile-chrome. Inspect Today and the Board assistant, two turns, folding while streaming, stop, pending approval and a plain answer. |
| .3 to .6, UI-02 and UI-03 | chat/mobile-repeated-tool-activity.spec.ts on mobile-chrome and chat/tool-execute-output.spec.ts on chromium. Check nested detail, repeated tools and output loading. |
| .4 and .5, UI-01 and UI-02 | today/decision-flow.spec.ts and chat/unread-divider.spec.ts plus its mobile counterpart. Verify decision access and initial placement. |

## Work orders

- [x] [Task 01: Present assistant rounds](task-01-present-rounds.md)

## Verification results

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

## Risks

Late history can renumber rounds. Narrow panels can clip times or focus rings.
Keep the neutral heading fallback and compare both themes at each width.
