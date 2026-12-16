---
status: active
system: ui
created: 2026-12-16
owners:
  - kandev
---

# Assistant conversation timeline requirements

## Overview

Readers need to distinguish their request, the work performed and the answer
at a glance. UI owns this presentation across the workspace assistant
panel or sheet and Task Thread. The task system owns execution and decisions.

## Terminology

A round is one identified agent turn. A phase is a contiguous run of related
activity within a round. A disclosure reveals the existing detail for a row.

## Requirements

### REQ-UI-ASSISTANT-TIMELINE-001: Scannable agent rounds

**Intent:** Let readers follow progress and inspect evidence without losing the answer.

#### Acceptance criteria

- **AC-UI-ASSISTANT-TIMELINE-001.1:** Each conversation shall show the prompt
  in a right-aligned dark rounded bubble, the activity below it, and the reply
  as left-aligned prose (capped at 72ch and inheriting the app sans font) with
  the known agent name shown when the author changes rather than repeated on
  consecutive replies from the same agent. Light mode shall extend the warm
  paper surface continuously across the conversation frame (header, left
  conversation sidebar, transcript, optional sticky prompt strip, and
  composer); dark mode shall keep the same unified dark-paper hierarchy.
- **AC-UI-ASSISTANT-TIMELINE-001.2:** A round with activity shall have one
  muted heading and hairline rule. Show a stable round number when known.
  Optional right-aligned context and counts shall describe actual, authorized
  evidence. A plain exchange shall omit empty activity chrome.
- **AC-UI-ASSISTANT-TIMELINE-001.3:** Opening a phase shall reveal a thin
  vertical guide and ordered rows with line icons, bold actions, subdued
  summaries and available durations. Individual details shall open independently.
  Only supplied thinking previews may be shown.
- **AC-UI-ASSISTANT-TIMELINE-001.4:** A completed phase shall have a check.
  Running, waiting, failed and stopped work shall remain distinguishable by
  text and shape. A confirmed manual stop shall appear once as a quiet status
  after the steps. Keep any actual reply and available recovery actions visible.
- **AC-UI-ASSISTANT-TIMELINE-001.5:** A pending approval or question shall
  remain actionable even when activity is folded. Folding or streaming shall
  preserve reading position, input, explicit expansion and reply order.
- **AC-UI-ASSISTANT-TIMELINE-001.6:** Narrow panels and phones shall reflow
  long text without page overflow. Per-message actions shall expose only `Copy`,
  compact timestamp, and one `More` menu (containing favorite, raw text,
  message metadata, fork, and model/duration details). Disclosures and message
  controls shall use semantic buttons, expose their state, support keyboard
  activation, and provide 44px touch targets on phones and coarse pointers.
  Retain focus, reduced motion, and WCAG AA readable contrast in both themes.

### REQ-UI-ASSISTANT-TIMELINE-002: Focused conversation composer and unified warm-paper frame

**Intent:** Keep reading space dominant across Task Thread and Assistant by
limiting composer chrome to essential actions and unifying the frame around the
transcript.

#### Acceptance criteria

- **AC-UI-ASSISTANT-TIMELINE-002.1:** The shared composer toolbar shall expose
  at most four default controls (`Attach`, `Model` selector, one `Options`
  trigger, and `Send`/`Stop` with unconditional accessible names). `Options`
  shall open a desktop `Popover` or phone bottom `Drawer` housing `Mode`,
  `MCP`, `Context (@)`, `Plan` when available, prompt enhancement, context
  reset, and one unified usage summary, with zero horizontal toolbar scrolling
  on phones.
- **AC-UI-ASSISTANT-TIMELINE-002.2:** The area above the composer shall show
  only active transient conversation state (queued messages, active todo
  progress, or one idle next-stage CTA) and no task-level metadata duplicates
  (PR/MR, dependencies, autopilot, task graph, share, or a second usage or
  session control). `Jump to latest` shall float bottom-right only when
  scrolled up, the sticky last-prompt bar shall default to off without a
  duplicate scroll button, and turn-cancellation failures shall surface a
  visible error toast.
- **AC-UI-ASSISTANT-TIMELINE-002.3:** The warm-paper palette (`--paper`,
  `--ink`, `--umber`, `--guide`, `--prompt` in light and dark themes) shall
  cover the full conversation frame (Task Thread header, Assistant header and
  left conversation sidebar, transcript, optional sticky prompt strip, and
  composer) without raw Tailwind accent borders (`violet`, `sky`, `orange`,
  `amber`, `yellow`, `slate-400`, `blue-400`). Phone Assistant sheets shall
  expose an explicit top drag handle for vertical resize, open conversation
  history in a bottom `Drawer`, and unify 44px touch targets across `<768px`
  and coarse pointers.

## Out of scope

Changing navigation structure, executor behavior, authorization, retention,
model reasoning access, or domain-specific analytics.
