---
version: 1
slug: "src-kanban-route-tsx"
primary_target: "src/kanban-route.tsx"
related_targets: ["src/app-shell.tsx"]
---

# Today Inbox and app shell

Scope: the app shell (top bar, navigation) and the Today Inbox at `/`, which replaces Home. Visitor mode: Operate. Later surfaces (task thread, board, change history, System Setup) inherit this world.

Audience and job: people who direct AI agents and rarely read code, at a desk in daylight, glancing back between other work. Job: see what needs them, decide it in place, check what finished and what is running, and start new work with one sentence. Developers are secondary. The subsequent task thread decision moves review to the code host and retains terminals only for CLI agents and agent sign-in.

Constraints: light and dark themes both ship (light leads); shadcn components from `@kandev/ui`; i18next copy in every locale; phone parity with native mobile patterns; WCAG AA, status never by colour alone.

## Direction contract

THESIS: While you were away, the assistant left you notes. Each open decision is a message slip you answer in place, and resolving it stamps it. Refuses the category default of a grey dashboard with a sidebar of cards and one blue accent.

OWN-WORLD: Cool white ground (#F4F5F7) with white panels, a heavy ink rule (#1A1A1A, 2px) under the top bar. Decision slips are flat colour fields: question pink (#F7C6CF), ready-to-ship canary (#F6E27A), irreversible as a white slip with an ink border and a red destructive button. Ink blue (#2C3E8C) is the selection and stamp colour. Rubber-stamp labels (rotated a few degrees, 2px border) mark Done, Confirmed and Undone. Dashed rules separate list rows. Bold grotesk headings (Schibsted Grotesk plus Noto Sans SC), compact body text. Dark theme: ink ground with the same slip hues dimmed, stamps in a lighter ink blue.

STORY: The visitor sees how many notes are waiting, answers each one with a button on the slip, sees the slip stamped and filed into Done, scans what is running, and types the next goal into the composer under the greeting.

FIRST VIEWPORT: A slim white rail on the left holds the workspace switcher, Today (with the waiting count on an ink-blue stamp), Board, the active task list, and Setup at the foot. The rail is separated from the content by the 2px ink rule. The content opens with a greeting headline stating how many notes are waiting, and a summary line. Below are two columns. On the left, `Needs you` is a row of slips, three across, each with a header strip (kind and time), title, plain-language body and two buttons. On the right, a 360px column holds `Done today` (stamped rows, undo where reversible) and `Running` (each row with its current phase). The composer is pinned to the bottom of the content, full width. The primary action is the first button on the first slip; the composer is the always-present start action. Layout follows plan UI-01; the chosen sketch's top tabs gave way to the rail the plan requires.

FORM: Message slip and receipt stamp (pick card, grounded position 1 of 7); seed:f74e99dd99003eda. Raises carried: state shown by fixed marks and text, not colour alone; colour quarantined to slips and stamps; empty space around the irreversible confirm; the next slip slides into the resolved slip's place. Signature move: resolving a slip stamps it and files it into Done with one short motion (reduced motion: instant).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
