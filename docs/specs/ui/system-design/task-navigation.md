---
status: current
system: ui
requirements:
  - REQ-UI-TASK-NAVIGATION-001
  - REQ-UI-TASK-NAVIGATION-002
---

# Task navigation system design

## Purpose and boundaries

This design extends existing URL and client-navigation primitives. It does not
introduce a router or route catalog. UI owns the reusable interaction; task
identity and dependency semantics remain in the task system.

## Requirement mapping

| Requirement | Design sections |
| --- | --- |
| REQ-UI-TASK-NAVIGATION-001 | URL authority, Link authority, Enforcement, Responsive behavior |
| REQ-UI-TASK-NAVIGATION-002 | In-place task conversation |

## URL authority

`apps/web/lib/links.ts::linkToTask` remains the only first-party workbench URL
builder. Keep the current `(taskId, layout?)` call shape compatible. Add an
options overload containing `layout?`, `sessionId?`, and `searchParams?`
(`URLSearchParams`) for current canvas and inbox contexts. Clone caller-owned
parameters; explicit layout/sessionId values replace matching keys. Preserve
other keys and repeated values. Encode the raw ID as one path segment exactly
once. Callers pass raw IDs, never pre-encoded IDs. Test both overloads.

Route matching can still recognize `/t/` and `/tasks/`. Compatibility redirects
use the builder for their destination. `/tasks` listings, `/office/tasks/`,
API paths, external URLs, and stored user-authored content are separate contracts.
Do not globally rewrite strings or historical content.

## Link authority

Add `components/routing/task-link.tsx::TaskLink`, a thin wrapper around existing
`components/routing/app-link.tsx`. Accept `taskId`, builder options, normal
anchor presentation props, and `onNavigated`; omit `href` from public props.
The wrapper calls `linkToTask`, forwards its ref, and owns no task/store state.
Existing compliant `Link href={linkToTask(id)}` consumers may remain; new direct
task anchors should prefer TaskLink. Programmatic navigation continues through
`useRouter().push(linkToTask(...))`.

Extend AppLink with an optional `onNavigated` callback called inside the
existing successful `pushNavigationState` callback, after the location event.
It must not run for cancelled guards, prevented clicks, external navigation,
modified clicks, or alternate targets. TaskLink delegates all click decisions
to AppLink. Do not duplicate the router's guard or browser-modifier logic.

DependencyRow uses TaskLink. The chip supplies a stable close callback through
DependencyLists, invoked only after committed same-tab navigation. Keep browser
Back semantics and anchor accessibility. Missing-task and access errors continue
through the existing destination route.

## Enforcement

Add a local ESLint rule and register it as an error on production TS/TSX in
`apps/web/eslint.config.mjs`. Test it using the existing local-rule pattern.

Reject hand-built root-relative task-detail URL expressions outside links.ts:
string literals with a nonempty task segment, interpolated templates, and string
concatenation beginning `/t/` or `/tasks/`. Permit bare prefix constants used
for route recognition; exclude tests, E2E, generated files, comments, API and
Office paths. Replace constructed comparison URLs with linkToTask too.

Also reject native JSX anchors whose href resolves to a task route or a
linkToTask call, and window.location assign/replace/href writes with such a
value. Resolve import aliases and simple local const aliases. Report a clear
replacement suggestion. Rule fixtures cover direct, aliased, concatenated,
and conditional forms plus benign route matching and API paths.

This is bounded static enforcement, not whole-program URL analysis. Unknown
runtime strings remain outside its proof. Do not claim all possible dynamic
links are statically verified. Add a wiring test that evaluates the real ESLint
configuration on a synthetic new production component so new directories are
covered. Start at zero violations by migrating current builders in the same
work order; no growing baseline or broad per-directory exemptions.

## Responsive behavior

Keep the current dependency popover on fine pointers and useTouchDrawer on
coarse pointers. Reuse shared Drawer safe-area handling and the single internal
list scroller. The nearest mobile navigation exemplar is
`components/task/mobile/session-task-switcher-sheet.tsx`; the dependency chip
already uses the appropriate brief-choice drawer. Task selection completes the
choice and goes to the workbench, so successful navigation dismisses the drawer.
Keep its header and close action, constrain long lists to the viewport, and
apply 44px row sizing only on touch surfaces. No new persisted state or copy.

## Validation

Component tests prove canonical hrefs, click interception, guard cancellation,
callback timing, modifier handling, and encoding. Desktop and Pixel 5 E2E
follow links in both dependency directions, verify target task content, dismiss
the disclosure, and exercise Back. Set a unique window property before clicking
and assert it survives; also observe main-frame document requests. A correct URL
alone is not evidence against reload. Check touch targets and drawer containment.

## Related contracts

[Mobile task navigation](../requirements/mobile-task-navigation.md) owns broader
task actions and mobile board navigation. This contract adds shared task-link
transport and URL construction across desktop and mobile consumers.

## Related decisions and alternatives

[Navigation manifest boundaries](../../../decisions/2026-08-04-navigation-manifest-boundaries.md)
retains top-level destination ownership.
[Settings save coordination](../../../decisions/0046-settings-route-save-coordinator.md)
retains dirty-navigation authority. No new route ownership registry is needed.
A URL helper alone cannot prevent raw anchors from reloading. A component alone
cannot cover imperative redirects. Reusing both existing authorities with a
thin wrapper and lint enforcement addresses these distinct failure modes.

## Implementation plans

- [Task link navigation](../../../plans/task-link-navigation/plan.md)

## In-place task conversation

Limit the new activation policy to the four listed origins. Keep `linkToTask` as
the canonical destination. Route unmodified primary clicks and equivalent keyboard
actions through one shell command accepting workspace, task, optional session and
return-focus target. Use `tasks-page-client.tsx` row activation, `useSidebarTaskSelection`,
TodayTaskRow and other Today task links, and the board's preview callback.
Check nested controls, drag and default prevention before claiming an event.
Do not intercept application-wide TaskLink, Office editing or explicit full-page links.

### Host and lifecycle

Extend the existing shell right-panel owner in `assistant-panel-host.tsx` with a
task target. Reuse `RightSidePanel` fluid layout and the board's width constraints.
Start at about half available width, reserving source space. When split minima
cannot fit, switch to a dismissible right drawer or the existing phone sheet
pattern. Keep the source tree stable. Reuse the single active-surface close
guard and park drafts before switching between Assistant and tasks.
A task is never added to Quick Chat history. No second board preview may mount.

Extract the existing TaskThread content from full-route dependencies and supply
panel close and maximize callbacks. Reuse session resolution, composer, activity,
decisions and Details. Migrate the existing board preview's URL handling, step
actions, menu guards, session focus and resize behavior to this owner. Preserve
supported board preview links and avoid duplicate ensure-session calls.
Use existing task/session data and authorization. Do not create an execution
on a selection that currently requires manual start. Resolve an explicit session
first, then actionable or unread session evidence where unambiguous, otherwise
use the task's normal selection. Validate ownership before attaching the composer.

### Navigation and recovery

Keep the origin URL and put a transient panel entry in router history on first
open. Merge existing history state. Replace that entry on task changes. Back
closes it, Forward revalidates ownership, and explicit close unwinds only a
matching entry. Preserve existing board URL parameters via its URL adapter.
Maximize navigates to the canonical task/session URL. Return to the exact source
when leaving it. Preserve scroll and focus on the invoking row or list fallback.
Mobile Back first consumes nested controls and then dismisses the sheet.
Keyboard resize keeps the composer above the safe area. Retain one transcript
owner across breakpoint changes.

Key asynchronous work by workspace, task, session and current selection generation.
Invalidate stale loads on switch, close, deletion and workspace change. Hide prior
content immediately. Show a localized retry or unavailable state within the panel.
Only a visible resolved transcript advances read state. Do not clear a decision
on view. Keep existing task diagnostics and avoid logging transcript data.
No change to saved task records, route permissions or remote execution contracts.
