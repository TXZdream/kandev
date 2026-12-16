# Kandev design

## Overview

Today answers two questions at a glance. What needs a decision? What finished while I was away? Keep one chronological stack of requests, a quieter record of completed work and a visible place to type the next goal. A task opens as one conversation with its outcome first.

Use the [Today direction contract](apps/web/.impeccable/surfaces/src-kanban-route-tsx.md) for the message slips and ink stamps. The interaction decisions in the [command center design](docs/specs/tasks/system-design/ai-native-command-center.md) govern how tasks open, how decisions resolve and where review happens.

## Colors

Use the semantic OKLCH variables in `apps/web/app/globals.css` and the base theme in `apps/packages/theme/src/globals.css`. Pair each colored surface with its matching foreground in both themes.

- Cool light gray surrounds white lists in daylight. Dark mode uses a dark ground and muted versions of the same slip colors. Conversation surfaces (Assistant panel and Task Thread) share a unified warm-paper frame (`#f6f1e7` in light mode, `#201f1c` in dark mode) across their header, history sidebar, pinned area, transcript, and composer.
- Pink (`--slip-question`) marks an open question, permission request or blocker. Use the same pair for Needs you in a thread. Canary (`--slip-ready`) marks review attention. Reserve these fields for decisions.
- Keep irreversible actions on the card surface with a two-pixel ink outline and a destructive confirmation button. Give Cancel equal access.
- Use ink blue (`--stamp`) for the waiting count and receipt marks. Keep the numeral or label legible at a slight angle. Separate the desktop rail with `--ink-rule`.
- Keep secondary text readable. Check contrast against the actual background of the row, including hover and focus.

## Typography

Use Schibsted Grotesk with Figtree, system and CJK fallbacks. Bold section labels, tabular counts and short outcome summaries support scanning. Limit conversational prose to 72ch. Reserve monospace in the main flow for branch names, commit IDs and pull request numbers.

## Layout

### Today and task threads

- The default desktop rail includes Today, Board, Automations, active tasks, collapsed Integrations and System Setup. Keep optional destinations available to custom layouts.
- Today opens a dashboard. Link four counts to decisions, running work, completions in the past 24 hours and automation failures. Put open decisions first and stack the sections on narrow surfaces.
- Open Assistant on demand at half the content width (persisting dragged widths across reopens) or in a half-height phone sheet with a top drag handle. Switch conversations from a collapsible left history sidebar on desktop (inline when wide or fullscreen, overlay when narrow) or an inset bottom drawer on phones, sorted by recent activity, with explicit Delete in the row menu rather than unlabeled close buttons. Preserve one conversation and composer through expansion, restoration, and navigation. Keep resolved decisions out of the active queue.
- In a task, open into a single-row compact header with an in-place Conversation | Details switch so the transcript and composer take the main viewport while outcome summary, workflow stages, code host links, and task metadata remain one click away. Pin open holds and confirmations above the conversation in both Task Thread and Assistant, collapse recent change receipts into a compact disclosure, distill the composer toolbar to Attach, Model, Options (Popover on desktop, Drawer on phones), and Send/Stop, collapse tool activity by turn, and review changes on the linked code host.
- Keep installation settings in System Setup and common edits in context. A CLI agent and agent sign-in may display their own terminal.

### Settings

Use a page or section heading before each bordered settings group. Put related simple preferences in divided rows. Do not repeat a row label as a card title. Group related form fields by purpose inside one bordered surface; the automation editor's When and Repeat runs sections are examples. Keep one effective inset inside the border, with equal outer insets for the first and last rows.

Resource lists and tables keep their existing interactions, headings, and actions. Specialized editors keep their existing layouts. See the [settings composition design](docs/specs/ui/system-design/settings-composition.md#shared-presentation-and-rollout) for details.

## Components

Use shadcn components from `@kandev/ui`. Do not import shadcn primitives from `@/components/ui/*`.

- Buttons: primary for the main scoped command; outline or ghost for secondary actions; icon buttons with tooltips for compact utilities.
- Menus: use for secondary commands, view options, scripts, layouts, and integration actions.
- Segmented controls: use for mutually exclusive view modes or range filters.
- Inputs: search and command inputs should be direct and compact, with loading and dirty states visible.
- Badges: use for counts and semantic state, not decoration.
- Tables and lists: use dense rows with clear hover, selected, focus, empty, and loading states.
- Assistant and sheets keep their close controls in the header. Restore focus to the opener on close.
- Dialogs and sheets: reserve for creation flows, confirmations, complex configuration, and mobile overflow navigation.

## Motion and accessibility

Use short transitions for state changes. Respect reduced motion and preserve the result through a static label. A completed task and an undone change are distinct outcomes.

Pair every status with an icon and text. Meet WCAG AA in both themes. Give icon controls accessible names and visible keyboard focus. On phones keep a single column with 44px touch targets and no horizontal document scrolling.
