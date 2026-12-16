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
  in a right-aligned dark rounded bubble, the activity below it and the reply
  as left-aligned text on the page with the known agent name above. Light mode
  shall use a warm paper background. Dark mode shall keep this hierarchy.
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
  long text without page overflow. Disclosures shall expose their state,
  support keyboard activation and provide 44px touch targets. Retain focus,
  reduced motion and readable contrast in both themes.

## Out of scope

Changing the composer, navigation, Today activity counts, executor behavior,
authorization, retention, model reasoning access or domain-specific analytics.
