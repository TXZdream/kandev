---
status: current
system: tasks
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-003
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
---

# AI-Native Command Center System Design

## Context and boundaries

Preserve the orchestrator, workflow engine, worktree, executor and
transport contracts. Unify the shell and conversational capabilities.
Route mutations through permission checks, receipts and confirmation.

## Requirement mapping

| Requirement | Design section |
| --- | --- |
| REQ-TASKS-COMMAND-CENTER-001 | Capability parity; Change journal and undo; Irreversible action hold; Live application of changes |
| REQ-TASKS-COMMAND-CENTER-002 | Today Inbox; Goal-to-task resolution |
| REQ-TASKS-COMMAND-CENTER-003 | Task Thread; Workbench removal |
| REQ-TASKS-COMMAND-CENTER-004 | In-place configuration; System Setup |
| REQ-TASKS-COMMAND-CENTER-005 | Visual system; Phone composition |

## Capability parity

- `ResolveBuiltinPackages` requires `PackageConfiguration` for attended
  `SurfaceKanbanTask`, quick chat and `SurfaceConfiguration`. Ignore stored
  opt-outs and remove the toggle from `BuiltinTaskPreferences`.
- Match HTTP scopes, including workflow management. On authenticated task
  and configuration streams, `ScopePrincipal` uses the recorded turn sender,
  falling back to the session actor only when absent. Reject mismatches,
  lookup failures and inactive users. Keep executor ownership unchanged.
- Queue adds and edits stamp the authenticated sender independently of client
  labels. Never merge across senders. Bind attribution to the dispatch
  session and retain worker credentials.
- All entries share quick chat and its manifest. Retire `ConfigChatProvider`
  and the separate configuration chat session kind.
- Prompt-injection exposure: task agents read untrusted repository content and
  now hold configuration tools. Containment comes from three properties, not
  from withholding tools: every reversible change is journaled and undoable,
  every irreversible change is held for the user, and every change is listed
  in the workspace change history. An ADR records this trade-off before
  implementation (see Related decisions).

## Change journal and undo

The workflow store (`apps/backend/internal/workflow/repository`) owns table
`workspace_changes`, because workflow steps are the first reversible resource.
The table is kind-generic; it is listed in the workflow store's required
tables.

```text
workspace_changes:
  id             TEXT PRIMARY KEY
  workspace_id   TEXT NOT NULL
  actor_user_id  TEXT NOT NULL
  session_id     TEXT NOT NULL   -- conversation that produced the change, '' for direct edits
  task_id        TEXT NOT NULL
  source         TEXT NOT NULL   -- 'assistant' (MCP principal present) | 'user'
  kind           TEXT NOT NULL   -- operation with a registered inverse
  container_id   TEXT NOT NULL   -- owning workflow or workspace
  resource_id    TEXT NOT NULL   -- affected step, workflow, task or workspace
  before_json    TEXT NOT NULL   -- snapshot the inverse restores
  after_json     TEXT NOT NULL   -- stored snapshot after the mutation
  status         TEXT NOT NULL   -- 'applied' | 'undone'
  created_at     TIMESTAMP NOT NULL
  undone_at      TIMESTAMP NULL
```

- REST, WebSocket and MCP use the workflow controller to journal step
  creation, update and reorder (AC-004.2). Deletion is irreversible.
  Read back saved defaults. Log journal failures after commit. The edit
  stands without undo if recording fails.
- `user_settings.update` references a private account inverse. Match
  account, workspace and changed values. Restore and consume atomically.
  Keep preference values out of shared receipts. Scope sidebar views to
  the conversation workspace without changing the startup workspace.
  Reject patches containing retired workbench preferences.
- `task_repository.base` keys by attachment. Distinguish target and caller
  tasks. Compare repository, checkout, branch, source, manual override and
  validated comparison target under task and attachment locks. On undo,
  recheck repository management, workspace and workflow. Restore only the
  selection. Refresh live maps and invalidate cached session bases even
  for a changed target on the same branch.
- Version utility and editor metadata and private notification names on
  undo. Hold behavior changes, runtime flags and maintenance. Recheck
  owner, permissions and state before applying.
- Conditionally restore provider defaults and GitHub presets. Redact preset
  receipts. Confirm GitHub scope and credential patches against row versions.
- Journal workflow edits from both tools as `workflow.update` and set
  name or description edits as `repository_set.update`. Include the label
  and changed fields, even empty strings. Use conditional writes. Undo
  requires workspace management, matches edited fields and binds the latest
  version to preserve other edits.
- Both settings tools route attended agent profile edits through the profile
  controller. A receipt for `agent_profile.update` contains the display name
  and changed scalar preferences only. These include model, fallback policy,
  indexing, approval, CLI passthrough, availability and Cursor MCP switches.
  Do not include command text, environment values or provider secrets in
  workspace history. Repeating a saved value creates no receipt.
- In attended conversations both profile update handlers authorize the
  requested fields against the settings catalog. Reject unregistered fields.
  Hold the whole request if any field lacks an inverse or the caller forces
  a disable. Show the profile name and sorted field labels. Keep values and
  the observed revision private. Confirmation checks permission and revision
  again and conditions the write on that revision. Return no profile payload
  to the originating conversation on replay. A confirmed mixed edit appears
  once in history without a partial preference receipt.
- Require organization configuration and workspace access for profile Undo.
  Match changed fields, validate the patch and guard its write by timestamp.
- MCP and catalog enablement edits share `agent_profile_mcp.enabled`.
  Show profile name and switch values. Reauthorize Undo and restore only
  the enabled column if it still matches.
- Localize receipts at render. Undo once without journaling the inverse.
  Delete newly created steps. Restore step edits independently of
  position and timestamps. Only reorders compare and restore order.
- `task_plan.write`, `walkthrough.write` and `task_document.write` expose
  titles and creation flags. Check task, workspace, workflow, version,
  plan comments, write access and document relationships. Remove new
  heads or restore content. Append plan and document restorations.
- `canvas.state` commits data and receipt together. Expose only the title.
  Undo checks instance authority and the key revision under lock.
- `task_review.publish` records an atomic batch. Share only task title
  and count. Restore displaced findings only when placement, runs and
  findings match. Require task write access. Reject MCP calls to the
  four operator-only review controls.
- `POST /api/v1/workspaces/:id/changes/:changeId/undo` returns `200` with the
  undone change. A conflict returns `409` with `error_code: change_conflict`
  and `blocking_change`, the newest applied change to the same resource in the
  workspace; it is null when the resource changed outside the journal
  (AC-001.5). An already undone change returns `409 change_already_undone`; a
  change outside the workspace returns `404`.
- `GET /api/v1/workspaces/:id/changes?limit=` returns up to 200 newest
  changes. Check workspace access before session access. Apply the optional
  session_id filter before the limit. A late read must not reverse an undo.
  ChangeReceipts loads three on entry and reconnect. Keep one disclosure
  per session, initially closed. Preserve pending edits and undo on refresh.
- `GET /api/v1/workspaces/:id/change-history` lists receipts and confirmed
  holds after workspace authorization, newest effective time and key first.
  A hold takes effect on confirmation. Page through `entries` with the
  workspace-scoped `next` key as `before` (default 50, maximum 200). Preserve
  timestamp precision, server order and the last page and cursor on failure.
- The workflow service publishes `workspace.change.applied` and
  `workspace.change.undone` with a top-level `workspace_id`. The gateway
  delivers them to that workspace only.
- Step REST responses keep their existing shape. MCP step tool results carry
  `change`, and the web client learns of changes through the events, keyed by
  `session_id`.
- `task.workflow` journals moves with `workflow_change` through
  `RecordResourceChange`. The destination workflow owns the receipt for
  the task. Undo restores the previous workflow, step and grouped agent
  choices if all three match the destination snapshot. Snapshots include
  display names. A card’s `workflow_change.origin_session_id` routes the
  receipt to the originating session in that workspace.
- `task.dependency` tracks one directed pair. Repeated requests are
  no-ops. Undo checks both tasks, permissions, cycles and later changes
  to that pair. Other dependencies stay intact.
- `workspace.defaults` records changed names, descriptions, task and
  configuration agents, executors and environments from PATCH or MCP.
  Snapshots retain display names. The write checks supplied fields.
  Undo restores all changed fields together after checking their current
  values and the workspace version.
- `task.update` commits title, description, priority, state and pending
  launch prompt edits together. Hide prompt snapshots. Undo compares
  changed fields and the task version. A prompt restore also requires
  the same launch digest and no sessions. Preserve unrelated fields.
- Record stage and workflow moves after commit in the caller's chat,
  including deferred moves at turn end. Undo checks workspace, workflow,
  destination and the committed transition ID under lock. Leaving and
  returning to that step invalidates the receipt.

## Irreversible action hold

- In ConversationHolds, select open holds via `useOpenAssistantHolds`; omit
  when empty. Pin open holds at the top of Task Thread and Assistant
  (`max-h-[25dvh]`) with `border-2 border-ink-rule`, `outline` Cancel, and AA
  dark destructive Confirm. Retain resolved history, errors, and receipts
  without optimistic removal.

- Each backend MCP action declares an effect class (`read`, `reversible`,
  `irreversible`, `review_control`, `settings`, `peer_message`, or `plugin_tool`) in `apps/backend/internal/mcp/handlers/effect_class.go`.
  Guard raw WebSocket calls too. Fail registration for unclassified actions.
- Bind peer messages, child stops and extra launches to the authenticated
  conversation. Confirm a child stop against the direct parent, workspace
  and active session set. Recheck incarnation, execution, state and turn
  inside the cancellation guard. Confirm extra launches against the target,
  workflow, caller incarnation and resolved profile version. Keep the launch
  prompt private. A stage transition alone leaves an explicit spawn valid.
- Require confirmation for explicit child interrupts before claiming
  delivery or answering a question. Bind the expanded prompt digest, caller,
  child session and turn. Recheck under the cancellation lock before
  queueing. Ordinary peer messages retain their normal delivery policy.
- Bind questions and timeouts to the caller. Serialize parent answers
  with the asking session's conversation revision. Only the winning
  claim may dispatch or release its answer on failure.
- Confirm canvas creation before writing files. Confirm publication with
  version and permissions. Recheck execution, target and owner. Match
  release authority, pending release and package digest before storage.
  Return only authoring identifiers, paths and activation status.
- `irreversible` covers deleting tasks, workflows, steps, profiles,
  task plans and walkthroughs. Bind plan and walkthrough deletion to task,
  workspace, item ID and version in the delete statement. Match the plan
  write token and comment revision too. Both tools relay pending
  confirmation to the agent.
  Validate cleanup options before previewing task deletion. Show retention,
  clean removal, discard and any consent to proceed without a clean check.
  Match task title and cleanup choices on replay. Fence deletion and
  reparenting to the reviewed workspace.
  Archive binds the task to its workspace because it can
  stop sessions and release worktrees. Workspace source and branch
  attachment can grant file access and create worktrees. Confirm against
  the current caller, target, permissions, resolved paths and branches.
  Confirm workflow creation and reject changed import selections.
  Confirm versioned repository, script, set membership and environment edits.
  Bind watch edits to configuration and fresh row versions.
  Show ordered set members. Exempt URL validation.
  Recheck review links and task permissions. PR/MR automation checks
  targets, heads, switches and prompt hashes per provider transaction.
  Earlier providers may succeed if a later one fails.
  Shared prompt writes recheck organization access, hide content and
  bind the prompt ID and revision. Automation writes recheck workspace
  authority and condition edits on parent and trigger revisions. Show
  names, fields and switches. Omit prompts, config and webhook secrets.
  Executor profile cards show targets and fields. Verify private executor
  or profile versions on replay, condition updates on those versions
  and return only profile ID and name.
- `settings` validates targets and fields. Executor tools and settings
  share cards. Reauthorize at confirmation and condition the update on
  the reviewed timestamp. Keep settings responses private.
- Confirm attended transfers in the source workspace. Show both paths,
  repeat authorization and compare the preview. Bind the reviewed step
  ID and name at commit. Preserve the original request for audited retries.
- After claim, client disconnects cannot cancel execution or finalization.
  Clear private arguments atomically on confirmation, failure or cancellation.
  Retain public metadata and leave previously resolved rows unchanged.
- Journal the agent MCP support switch as `agent.supports_mcp`. Hold a
  path edit with its accompanying switch, or a profile creation, against
  the parent agent revision. Check organization configuration permission
  at preview and confirmation. Guard the update or insert in the store.
  Expose the agent, profile name, field labels and switch intent only.
- Replacing a profile's MCP server map can change executable commands
  and external destinations. In an attended conversation, hold the entire
  request, including any accompanying enable or disable switch. Expose
  the profile name, switch intent, server names to set and names to remove.
  Store the request and observed document version privately. Confirmation
  repeats authorization and checks the document version again at the write.
  An absent document requires an insert with conflict rejection. The
  confirmation result omits the returned server document.
- `plugin_tool` resolves the effect after validating the input against the
  active declaration under the plugin dispatch lease. In attended task
  conversations, only explicitly read-only tools without a destructive
  annotation run immediately. Other calls require confirmation bound to
  the installation and policy version. The public card identifies the
  plugin and tool. The private request stores the validated arguments,
  original invocation ID and execution context. Confirmation rechecks
  the task, session, workspace, declaration and binding before the RPC.
  Managed conversations, external clients, automation and coordinator
  tools retain their separate authorization policies.
- An `irreversible` call from an attended conversation (kanban-task,
  office-task, or configuration principal) stores an `assistant_holds` row in
  the workflow store beside the change journal: id, workspace, session, task,
  surface, action, validated payload, plain-language summary, affected objects
  with resolved names, and status `held|executing|confirmed|failed|cancelled`.
  The agent receives `awaiting_user_confirmation` with the hold id and is told
  not to retry. Automation, coordinator, and external principals are not held;
  the coordinator keeps its own proposal flow.
- `GET /workspaces/:id/holds?status=` lists holds.
  `POST /workspaces/:id/holds/:holdId/confirm` claims `held -> executing`
  once. Dispatch stored arguments through the guarded dispatcher with
  the original conversation and confirming identity. Record `confirmed`
  or `failed`. Cancel transitions only `held` to `cancelled`. Repeated
  decisions return the existing state.
- Both decisions queue a message to the originating session. Check
  `session.prompt` before consuming an open hold.
- `assistant.hold.created` and `assistant.hold.updated` events carry
  `workspace_id` at the top level for gateway scoping.
- Held items appear in `Needs you` (AC-002.2).

## Live application of changes

- Only a step's `configure_session` edits need acknowledgement from the
  original session of each task there. Comparison bases use the repository
  tracker. Tools read live state.
- The journal emits `workspace.change.applied` with `applying: true`.
  History retains pending and failed states in process. Idle sessions
  switch immediately, stopped sessions use saved overrides on launch,
  and busy ones switch at `agent.ready` before queued prompts.
- Keep the affected session values before a live edit. Undo retires
  pending acknowledgements and restores matching fields on the same
  route, preserving later choices. Retry failed switches at readiness.
- Emit `workspace.change.apply_failed` on lookup, switch or save errors.
  Emit `workspace.change.effective` only after all affected sessions
  succeed. Both include `workspace_id` and `change_id`. Handle results
  arriving before the receipt (AC-001.7).
- Record success in `workspace_changes.apply_effective` for
  the matching workspace and applied step edit. Undo clears it. History
  can recover a missed acknowledgement on reconnect. A missing
  pending flag alone never proves success.
- Keep [Restart session](../requirements/configuration-chat-restart.md)
  for recovery of stuck conversations.

## Today Inbox

- `apps/web/src/today-inbox-route.tsx` owns Home. Keep `/board` and legacy
  board links. TodayInboxPageClient renders a scrollable dashboard.
  Move TodayStarters and legacy draft recovery into empty assistant setup.
- Link groupTodayTasks counts to matching lists. Merge questions, failures,
  holds, PRs and blocked tasks via mergeNeedsYou, oldest first. Reconcile
  with todayBadgeCount. Keep inline decisions above running and done lists.
  Only replace a row's controls with a focus link while the visible panel
  owns that hold. Selection alone never hides it. Keep task paging at 100
  and deduplicate by ID.
- Join useWorkspaceAutomations with useAutomationSummaries by workspace
  and automation ID. Reuse latest run outcomes, failure links, invalidations
  and independent retries. Link management to /automations. Avoid stale
  counts during workspace switches. Stack columns when narrow.
- Gate question and PR inputs, counts and PRAttentionStatusBlock on
  needsYouInbox. Always render independent rows. Derive counts and empty
  state together. Distinguish idle, loading and error. Respect pagination
  and treat complete not_configured reads as settled.
- The shell refreshes holds and failures even without the dedicated Inbox.
  `GET /api/v1/workspaces/:id/tasks/attention` checks access and returns
  blocked and permission task IDs. Exclude archived, ephemeral and non-board
  tasks and check only input-capable sessions for actions. Both projections
  coalesce invalidations, skip represented tasks and defer question visibility
  to Inbox. Its own badge counts questions and PR attention only.
- Refresh the 24-hour Done window by task update time every 30 seconds.
  Near-visible rows use the latest agent reply among 20 messages, falling
  back to the description.

## Goal-to-task resolution

- `create_task_from_goal` checks assistant session and workspace write
  access before listing choices and again on creation. Use the specified
  repository, otherwise the last used or sole repository. Return
  `ambiguous` for ties or a missing explicit choice with alternatives.
  Use the last used visible workflow or first visible one and the
  workspace default agent (AC-002.5).
- The assistant keeps the task card outside collapsed tool groups and
  renders each resolved choice as a chip. The workflow chip opens the change-workflow
  dialog and the change is journaled as `task.workflow`. The task starts its
  agent on creation, so the repository and agent chips are read-only: changing
  either after the agent has started cannot be undone cleanly (user decision,
  2026-12-11).

## Task Thread

- TaskThread owns a single-row header (`Conversation | Details`, one session
  picker; pass `hideSessionsDropdown`). Details owns outcome, description,
  summary, stages, branch/PR/MR, dependencies, autopilot, graph, share, and
  usage. Link a published branch only for one repository with matching provider
  and same-name origin upstream.
- Keep top-pinned decisions outside both panels and collapsed `ChangeReceipts`
  (`None`, not `∅`). Hide the inactive panel without remounting
  `TaskThreadBody`, keeping scroll, stream, and draft. Shared composer and
  warm-paper rules live in `ui/system-design/assistant-timeline.md`.
- Fold tool activity by turn; keep verification cards, plain HTTP(S) host
  links, and 72ch `--font-sans` prose in order.
- Completed tasks show `Done`. Otherwise a blocked task, pending action or
  hold shows `Needs you`. A failed task, session or open PR/MR check shows
  `Failed` before running sessions show `Working`. With at least one open
  PR or MR, all open checks and pipelines must pass for `Ready for review`.
  Other tasks show the idle state.
- `useTaskThreadSession` owns the session lifecycle of an open task: it picks
  the session to show, ensures the first one, resumes it after a restart, and
  marks it focused. `TaskThreadFeedback` reports task-level failures (stage
  move, session start, recovery, stale task read) between the header and the
  conversation. `useLiveTask` merges later board events into the loaded task.
- On a phone the title opens the task picker and the header carries the app
  navigation trigger, because the sidebar is hidden there.
- Legacy query parameters are read and discarded by the route loader
  (AC-003.7).
- A CLI-mode session (`is_passthrough`) renders its agent terminal as the
  thread body in place of the transcript; header, pinned decisions, and stage
  chip stay. This is the only task-route terminal.
- The header mounts the `chat-top-bar` plugin actions. Its `Panels` menu
  lists Plan, eligible background work, plugin panels and linked canvases.
  Panels dock beside the active conversation on desktop and cover the screen
  on phones. Plugin panels retain `PluginTaskPanelProps`. Canvas links open
  the standalone route on both layouts.
- Changed files render as a summary card (file count, additions, deletions)
  linking to the pull request; review comments live on the code host.

## Workbench removal

- Delete frontend mounting and registrations for Dockview layouts, Monaco
  editors, file tree, LSP status and controls, embedded VS Code launchers,
  shell and Quick Terminal xterm panels, the host shell dialog, diff viewers,
  in-app diff comments, and `DiffWorkerPoolProvider`, and their preference
  pages. Remove the `dockview-react`, Monaco, and diff dependencies once
  unreferenced. `@xterm/*` stays for the two exempt terminals: the CLI-mode
  session terminal and the agent sign-in terminal, which moves into System
  Setup (user decisions, 2026-12-11).
- Removal follows the Task Thread: `TaskThread` shipped behind
  `features.todayInbox`; the workbench is deleted on the same branch that
  retires the flag, so no release loses the task view before its replacement
  is complete. Deleting the workbench removes the flag's off path, so the flag
  graduates instead of staying as a kill switch: its key and environment
  variable join the retired runtime-flag identities, the Today Inbox, Task
  Thread, System Setup, and in-place overlays are unconditional, and the
  assistant always receives the goal-to-task capability.
- Backend packages `lsp`, `editors`, `terminal`, and `quickterminal`, the
  user-shell API, the host-shell route, and the MCP authenticate route stay
  until a separate cleanup confirms no runtime path depends on them; their
  HTTP routes stop being called by the web app. Sign-in failures that used to
  open a shell show text guidance and a retry action instead (AC-004.12). Worktree, commit, push, and PR
  paths are untouched (AC-003.6).
- Code and change evidence is read-only (AC-004.13). `ToolEditMessage` is one
  row with the path, a `LineStat` from the mutation's unified diff, and a
  copy-path button; the turn changed-files card keeps its tree and counts
  without the Open diff entry. The `onOpenFile`, `onOpenFileAtLine`, and
  `onOpenHistoricalDiff` props are gone, so markdown file links resolve to a
  `data-markdown-file-reference` span titled with the workspace path. The
  comments store keeps every source so pending comments from earlier
  versions still render and deliver; only plan, agent-message, and PR
  feedback comments have producers. `@pierre/diffs` is removed; the
  rich-output patch preview renders its own lines.
- Editor preferences are gone (AC-004.14). The Terminal & Editors page becomes
  the Terminal page at `/settings/preferences/terminal`; the old address and
  the legacy `general/editors`, `general/shell`, and `general/terminal` paths
  redirect there. It keeps the preferred shell, which the backend applies to
  local agent environments, and the terminal font used by the CLI-mode and
  sign-in terminals. The store drops the editors slice and the editor, LSP,
  and Markdown-preview user settings; the backend keeps their fields.
- The remaining workbench task panels are gone (AC-004.15): Files, Changes,
  Review, commit details, Browser, PR and MR detail, docked agent tabs, the
  phone task bottom navigation, task shell output, host editor launch, and
  hosted VS Code. Their backend WebSocket actions and MCP tools stay for API
  clients and agents; no web surface calls them.

## In-place configuration

- Overlays under `apps/web/components/in-place-config/`: workflow stages and
  instructions, workspace defaults, repository selection. Desktop: a right
  sheet; phone: a bottom drawer with internal scroll. The underlying route
  stays mounted (AC-004.3).
- Overlays call the same journaled service endpoints as assistant tools and
  render the returned receipt with `Undo` (AC-004.2).
- Entry points: board column headers and the phone column switcher, the Task
  Thread stage bar, the assistant task card workflow chip, and a `Workspace
  defaults` action in the Today header. Workflow and step create and update
  endpoints return their journaled change alongside the resource.
- The workspace has no approval-preference setting; the defaults overlay
  edits the default agent.

## System Setup

- System Setup lives at `/system-setup` (`/setup` is the pre-auth first-run
  account page). It is one index page with anchored sections: Agents and
  credentials, Connections, Executors, Updates and backups, then Preferences,
  Workspace, and Administration. Each row opens the existing settings page,
  one level deep; page content is not rewritten (user decisions, 2026-12-11).
- Settings pages keep their `/settings/*` URLs, so every old link still
  resolves (AC-004.7) without a redirect table. Bare `/settings` redirects to
  `/system-setup`; a settings page's back link and breadcrumb lead to System
  Setup, and the sidebar no longer swaps to the settings tree.
- Rows reuse `SETTINGS_MENU_SECTIONS` items, so labels, icons, and access
  gating have one source; a unit test fails if a menu page is missing.
- `SettingsNavigationProvider`'s return-to-route treats `/system-setup` and
  `/settings/*` as one visit, so closing returns to the route the user left
  (AC-004.6).

## Visual system

Follow `DESIGN.md`, `apps/packages/theme`, and `assistant-timeline.md`: reserve
attention for `Needs you`, `<=72ch` `--font-sans` prose, mono only for
branch/commit/PR IDs.

## Default navigation

The default desktop kanban rail shows Today with its attention count,
Board, Automations, active tasks and System Setup. New Task and Assistant are actions.
Integrations remains collapsed by default for access to provider and plugin
destinations. The Today header links to the full Inbox.

The user service marks a new or reset workspace layout with
`use_default_visibility`. The desktop projection hides the separate Inbox,
Coordinators and Canvases rows, while Office, the phone menu
and a selected Threads home keep their existing navigation. A saved layout
clears the marker and uses explicit visibility on all surfaces. The revision
still advances on reset so stale writes cannot overwrite a newer choice.

## Assistant panel

- Keep one `AssistantHost`, `QuickChatProvider`, and `AssistantPanel` portal
  sharing `QuickChatModal`, setup, and `QuickChatSessionView`. Only explicit
  launch opens/focuses it; keep timeline, drafts, and creation recovery on
  close.
- Replace horizontal `QuickChatTabStrip` and `@dnd-kit` sorting with
  `QuickChatHeader` and collapsible left `QuickChatHistorySidebar` (~220px):
  inline when width >= 760px or fullscreen; collapsed overlay in narrow split.
- Sort persisted chats by recency descending (`lastSettledAtBySession`,
  `updated_at`, `started_at`). Persisted rows put Rename and destructive
  `Delete` (`QuickChatDeleteDialog`) in their menu; setup keeps discard `×`,
  `+` focuses active setup, and kind switch keeps draft/attachments.
- Keep split/fullscreen in `AssistantPanelProvider`; persist desktop width via
  `useAssistantPanelWidth` (default half content width, viewport-clamped).
  Single `Escape` closes the panel once no inner overlay claims it, then
  restores focus. Keep `RightSidePanel` mounted and background inert in
  fullscreen.

## Phone composition

- Stack Today below a 2x2 summary. Start Assistant as a half-height sheet with
  top drag handle, compact header, and bottom `Drawer`
  (`QuickChatHistoryDrawer`) for conversations. Expand for keyboard, clear safe
  areas, lock scroll, restore focus, use bottom `Drawer` for composer `Options`,
  and keep 44px targets under `<768px` and coarse pointers.
- Board: one stage column at a time with a stage switcher, reusing
  `apps/web/components/kanban/mobile-column-tabs.tsx`.
- Overlays: inset bottom drawers. Shared Zustand slices and WebSocket
  subscriptions; only presentation branches on `useResponsiveBreakpoint`.

## Failure and recovery

- Denied Undo returns `403` and explains the permission on the applied
  receipt. Hidden resources appear missing.
- Undo conflict: `409` with the blocking change; receipt stays `Applied` and
  shows the blocker.
- Hold confirm after the agent session ended: the action still executes and
  the result is posted to the thread as a system message.
- Assistant unavailable: inbox, board, overlays, and Task Thread headers keep
  working from stores; the composer shows a retry state.
- No `workspace.change.effective` within 30 seconds: the receipt shows the saved
  settings are still waiting unless a failure was reported.

## Security

- Handler-level authorization equals HTTP API authorization for every tool.
- Hold execution uses the stored validated arguments, never re-generated ones.
- Journal updates only record acknowledgement and Undo.

## Observability

Track journal outcomes, hold transitions, time to first confirmation claim
and time to live acknowledgement. See [expvar counters and latency buckets](../../../agent-observability.md).

## Related decisions

- [Assistant parity ADR](../../../decisions/2026-12-10-user-parity-assistant-tools.md)
  records the accepted capability and confirmation policy.
- [ADR 0046: Settings Route Save Coordinator](../../../decisions/0046-settings-route-save-coordinator.md)
  continues to govern `/setup` form saves.
