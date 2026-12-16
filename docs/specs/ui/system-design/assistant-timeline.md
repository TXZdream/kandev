---
status: current
system: ui
requirements:
  - REQ-UI-ASSISTANT-TIMELINE-001
  - REQ-UI-ASSISTANT-TIMELINE-002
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
| REQ-UI-ASSISTANT-TIMELINE-002 | [Composer chrome](#composer-chrome) and [Visual treatment](#visual-treatment) |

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

## Composer chrome

- Dissolve `ChatStatusBar` as a permanent task-metadata strip. Remove PR/MR
  chips (`ComposerCIStatus`), dependency/autopilot chips, task graph, share,
  Open in Threads, auto-scroll, scroll-to-start, scroll-to-last-prompt, and
  `ConversationUsageDisplay` from above the composer. Render at most 1 to 2
  active transient pills (queued messages, active todo progress, or an idle
  next-stage CTA) and float `JumpToLatestButton` at the bottom-right of the
  transcript when scrolled away from the bottom.
- Distill `DesktopChatInputToolbar` and `MobileChatInputToolbar` to at most
  four default controls: `Attach`, `Model` selector, `ComposerOptionsMenu`
  (desktop `Popover` / phone inset bottom `Drawer` holding `Mode`, `Plan` when
  available, `MCP`, `Context (@)`, `Enhance prompt`, `Reset context`, and one
  unified `Usage` summary), and `Send`/`Stop` with unconditional `aria-label`.
  Remove horizontal toolbar scrolling on phones.
- Default `showAnchoredPromptBar` to `false`; when enabled, render a slim
  single-line warm-paper bar aligned to `.prompt-bubble` without a duplicate
  `ScrollToLastPromptButton`. Show an error toast when `handleCancelTurn` fails.
- Add an explicit top drag handle to the phone Assistant sheet for vertical
  expand/restore, open conversation history in an inset bottom `Drawer` instead
  of a horizontal tab strip, and unify 44px touch targets and mobile menu
  breakpoints across `<768px` and coarse pointers.

## Visual treatment

Extend the semantic warm-paper reading tokens to the entire conversation frame
(Task Thread header and shell, Assistant header and collapsible left history
sidebar, transcript, optional sticky prompt strip, and composer) so there is no
warm-vs-cool seam inside an active conversation. Light targets are paper `#f6f1e7`, ink and
prompt `#2b261f`, pale prompt text, muted umber `#716553`, a sand rule, green
completion and a blue thinking icon. Use dark paper surface tokens (`#201f1c`,
`#f5eedf`, `#cabea9`, `#514b41`, `#49443c`) at night. Remove raw Tailwind
accent borders (`violet`, `sky`, `orange`, `amber`, `yellow`, `slate-400`,
`blue-400`) inside conversation chrome. Keep body type at the app reading size
inheriting `--font-sans` (`Schibsted Grotesk`) with roughly 1.65 line height
and a `max-w-[72ch]` prose measure. Suppress repeated `TimelineAuthor` headers
when consecutive agent messages share the same author. Keep `MessageActions`
to `Copy`, compact relative timestamp, and one `More` menu (favorite, raw
text, metadata dialog, fork, model/duration) with AA contrast and 44px touch
targets on phones and coarse pointers. Use semantic `<button>` elements for
all expandable rows. Cap prompts at 84% on desktop and 92% on phones with a
tighter lower trailing corner. Use 24px between blocks, 8px between related
rows and one 1px guide. Avoid nested panels. Align durations and chevrons at
the trailing edge. Use panel width to reduce indentation and wrap summaries
below actions. Keep controls at least 44px on touch, with visible focus and
localized accessible names. Respect reduced motion and AA text contrast. Keep
one scroll region.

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
