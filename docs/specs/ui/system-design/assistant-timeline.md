---
status: current
system: ui
requirements:
  - REQ-UI-ASSISTANT-TIMELINE-001
---

# Assistant conversation timeline system design

## Purpose and boundaries

The [presentation contract](../requirements/assistant-timeline.md) applies to
shared chat transcripts. Preserve the [on-demand Assistant and Task Thread](../../tasks/requirements/ai-native-command-center.md).
The coordinator activity chip, CLI sessions and other application surfaces retain their layouts.

## Requirement mapping

| Requirement | Design section |
| --- | --- |
| REQ-UI-ASSISTANT-TIMELINE-001 | [Control flow](#control-flow) and [Visual treatment](#visual-treatment) |

## Components and responsibilities

QuickChatMessageSurface and TaskChatPanel already render MessageList.
Use the existing native list and MessageRenderer. ChatMessage owns prompt
and response typography. TurnGroupMessage and ExpandableRow own disclosures.
Keep the native list's row IDs, unread anchors and beforeMessages slot.
Use the existing chat scope to limit styling to the intended surfaces.

## Data and contracts

Use the existing ordered RenderItem sequence from use-processed-messages.
A TurnGroup ID identifies a contiguous run. Several runs can share a turnId.
Place the round heading on the first activity for a turn, preserving intervening
answers, standalone cards, subagents and permission messages. Keep single
activities usable without introducing a second wrapper button. Leave unkeyed
history in source order. Never number by a partial page index. Use existing
turn order only when the start of the session is known, otherwise use a
localized activity label. Omit the context slot without a suitable source.

## Control flow

1. Render the prompt through the existing bounded body and attachment path.
   Preserve copy, metadata, task links, comments, attribution and Markdown.
2. Prefer a supplied safe phase title, otherwise localize a neutral summary.
   Keep completed activity folded initially. Show live work in the assistant panel or sheet. Preserve the Task Thread collapsed default. Keep explicit
   toggles scoped to session and group during updates. Pending decisions take
   precedence over folding. Use the existing repeat compaction and child tool maps.
3. Reuse the existing thinking preview and tool detail renderers. Use measured
   step times only when provided. Keep prompt duration semantics unchanged.
   Preserve lazy retrieval of projected shell output.
4. Keep status independent of the final Markdown reply. An earlier completed
   phase may precede a stopped turn. Only explicit user cancellation warrants
   the manual-stop label. Reuse the terminal notice and existing retry handler.
   Never generate an answer or trigger a retry from a display change.

## Visual treatment

Scope semantic theme tokens to the transcript. Light targets are paper
`#f6f1e7`, ink and prompt `#2b261f`, pale prompt text, muted umber
`#716553`, a sand rule, green completion and a blue thinking icon.
Use dark surface tokens and a contrasting raised bubble at night. Keep body
type at the app reading size with roughly 1.65 line height. Cap prompts at
84% on desktop and 92% on phones with a tighter lower trailing corner.
Use 24px between blocks, 8px between related rows and one 1px guide. Avoid
nested panels. Align durations and chevrons at the trailing edge. Use panel
width to reduce indentation and wrap summaries below actions. Keep controls
at least 44px on touch, with visible focus and localized accessible names.
Respect reduced motion and AA text contrast. Keep one scroll region.

## Failure and recovery

Unknown activity keeps its current renderer. Missing times, names and metrics
leave no placeholder. Retained-output notices, errors, pending permissions
and actual receipts remain readable. Preserve scroll restoration during
backfill and do not move focus when a reply arrives.

## Persistence

Disclosure state is local. No schema, API, stored preference or migration changes.

## Security

Keep existing redaction, Markdown sanitization, permission gates and
[thinking preview](../requirements/thinking-message-preview.md) boundaries.
Never derive a preview from hidden reasoning, credentials or raw tool arguments.

## Observability

Use rendered accessibility state, existing message IDs and Playwright traces.
No new telemetry or transcript logging.

## Related decisions

- [Project shell output and fetch on demand](../../../decisions/0042-project-shell-output-and-fetch-on-demand.md)
