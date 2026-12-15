---
status: draft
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

This design changes how users reach and steer existing capabilities. The
orchestrator, workflow engine, worktree isolation, executors, and agent
transports keep their contracts. Three boundaries change:

- **Tool capability resolution.** Today `ResolveBuiltinPackages`
  (`apps/backend/internal/agent/mcpconfig/builtin_policy.go`) adds
  `PackageConfiguration` as `required` only for `SurfaceConfiguration`. On
  `SurfaceKanbanTask` the package is `available` and off unless a per-task
  preference enables it. That is the source of "different permissions per
  entry point".
- **Change safety.** Configuration tool handlers
  (`apps/backend/internal/mcp/handlers/config_*_handlers.go`) write directly.
  There is no record of the prior state and no undo. A step's session
  settings reach a session only when its task enters the step.
- **Web shell.** `apps/web/src/app-shell.tsx` mounts three separate assistant
  hosts (`ConfigChatProvider`, `QuickChatProvider`, `WorkspaceCopilotHost`).
  Task detail renders `DockviewDesktopLayout`
  (`apps/web/components/task/dockview-desktop-layout.tsx`). Home is
  `apps/web/src/kanban-route.tsx`.

## Requirement mapping

| Requirement | Design section |
| --- | --- |
| REQ-TASKS-COMMAND-CENTER-001 | Capability parity; Change journal and undo; Irreversible action hold; Live application of changes |
| REQ-TASKS-COMMAND-CENTER-002 | Today Inbox; Goal-to-task resolution |
| REQ-TASKS-COMMAND-CENTER-003 | Task Thread; Workbench removal |
| REQ-TASKS-COMMAND-CENTER-004 | In-place configuration; System Setup |
| REQ-TASKS-COMMAND-CENTER-005 | Visual system; Phone composition |

## Capability parity

- `ResolveBuiltinPackages` adds `PackageConfiguration` with origin `required`
  for every user-facing conversational surface: `SurfaceKanbanTask` sessions
  that the user messages directly, quick chat, and `SurfaceConfiguration`. The
  per-task `available` toggle for this package is removed from
  `BuiltinTaskPreferences` validation; stored preferences that disable it are
  ignored on read.
- Authorization stays at the handler boundary. Each configuration handler
  already resolves the acting user; it checks the same `authz` scopes the HTTP
  API uses for that mutation (for example `SCOPE.workspaceManage` for
  workflows). The assistant never holds broader authority than the user who
  sent the turn.
- `ConfigChatProvider` and the separate configuration chat session kind are
  retired. Every assistant entry point uses the quick-chat session path with
  the unified manifest. One assistant identity, many entry points.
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

- The workflow controller journals step create, update, and reorder. REST,
  WebSocket, and MCP all call the controller, so every entry point journals
  identically (AC-004.2). Step delete is irreversible and is not journaled.
- The mutation commits first; the record follows. A failed record is logged
  and leaves that change without undo; it never fails the mutation.
- The after snapshot is the step as read back from the store, so it carries
  store-filled defaults.
- Assistant base edits use `task_repository.base` keyed by attachment ID.
  Keep the target task ID separate from the conversation task. Record only
  repository identity, checkout, branch, selection source, manual override
  and validated provider comparison target. Compare the same fields under
  the task and attachment locks on edit and undo. Restore the original
  selection without overwriting unrelated attachment metadata. Recheck
  repository management access and task workspace and workflow on undo.
  A changed comparison invalidates cached session bases and refreshes live
  branch and comparison maps even if the branch name stays the same.
- The task service records assistant edits to workflow metadata as
  `workflow.update`. Both workflow tools use a conditional write against
  the observed workflow revision. Store changed fields only, including
  explicit empty strings. The workflow name identifies the receipt.
  Undo requires workspace management permission, checks the changed fields
  and uses the latest matching revision to preserve other edits.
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
- Undo of a profile edit requires the current caller's organization
  configuration permission in addition to workspace access. It checks the
  changed fields against the recorded result, then reuses profile validation
  and applies just those fields against the observed database timestamp.
  A newer write during validation also blocks undo.
- Both the MCP configuration tool and the settings catalog journal an
  isolated enable or disable operation as `agent_profile_mcp.enabled`.
  The receipt contains the profile name and the old and new switch values.
  Undo reauthorizes the caller and patches only the enabled column when
  the observed value still matches. Other server settings remain untouched.
- The UI renders the summary from `kind` and the after snapshot, so it is
  localized at render time.
- Each kind has one inverse operation:
  - create: delete the step.
  - update: restore the before snapshot, keeping the step's current position.
  - reorder: restore the previous order.
- An undo applies the inverse without journaling a new change and marks the
  original `undone` exactly once.
- Conflict detection compares content, not revisions. A step conflicts when
  its stored content, ignoring position and timestamps, differs from the after
  snapshot. A reorder conflicts when the current order differs from the
  recorded order. Position belongs to reorder changes, so reordering never
  blocks undoing a step edit.
- `POST /api/v1/workspaces/:id/changes/:changeId/undo` returns `200` with the
  undone change. A conflict returns `409` with `error_code: change_conflict`
  and `blocking_change`, the newest applied change to the same resource in the
  workspace; it is null when the resource changed outside the journal
  (AC-001.5). An already undone change returns `409 change_already_undone`; a
  change outside the workspace returns `404`.
- `GET /api/v1/workspaces/:id/changes?limit=` returns the newest changes
  first, at most 200 (AC-001.8). The optional `session_id` filter checks
  session access after workspace access and filters before the limit. Task
  Thread and Assistant load the latest three receipts on entry and reconnect.
  A late history read cannot clear a pending application or reverse an undo.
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
- `task.update` captures only changed title, description, priority and state
  values from an assistant field write. Undo compares those fields, then
  restores them with a task version check. Unrelated fields stay intact.
- `task.stage` records an assistant move within a workflow using the
  committed source step. Undo requires the same workspace, workflow and
  destination step and uses a conditional human move.

## Irreversible action hold

- Each backend MCP action declares an effect class (`read`, `reversible`,
  `irreversible`, `settings`, or `plugin_tool`) in `apps/backend/internal/mcp/handlers/effect_class.go`.
  Guard raw WebSocket calls too. Fail registration for unclassified actions.
- `irreversible` covers deleting tasks, workflows, steps, profiles and
  task plans. Archive binds the task to its workspace because it can
  stop sessions and release worktrees. Workspace source and branch
  attachment can grant file access and create worktrees. Confirm against
  the current caller, target, permissions, resolved paths and branches.
  Confirm workflow creation and reject changed import selections.
  Confirm versioned repository, script, set and environment edits.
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
- `settings` uses the validated resource target and field paths. Executor
  and executor profile changes use the same confirmation cards as the
  dedicated tools. The settings adapter authorizes before the preview and
  again when applying the stored request. The server passes the observed
  timestamp to the conditional executor or profile database update. The
  original settings response stays out of the conversation.
- When a hold becomes confirmed, failed or cancelled, clear its private
  request in the same conditional update. Preserve the request during
  execution and keep public metadata for history. This transition does
  not rewrite previously resolved rows.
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
  exactly once, re-dispatches the stored payload through the guarded
  dispatcher as the originating conversation with the confirming user's
  identity (handler authorization runs against current state), then records
  `confirmed` or `failed`. `.../cancel` moves `held -> cancelled`. Resolving a
  hold that is no longer open returns it unchanged, which makes both calls
  idempotent; a cancelled hold can never be confirmed.
- The outcome reaches the agent as the session's next queued message, which
  works whether the session is idle, running, or ended.
- `assistant.hold.created` and `assistant.hold.updated` events carry
  `workspace_id` at the top level for gateway scoping.
- Held items appear in `Needs you` (AC-002.2).

## Live application of changes

- Assistant tools read current workspace state on every call, so a change is
  in effect for the conversation that made it as soon as it commits. Of the
  journaled kinds, only a `workflow_step.update` that changes the step's
  `configure_session` on-enter action needs a turn-boundary acknowledgement.
  It affects the original session of each task in that step. Comparison base
  changes use the repository tracker refresh path independently.
- When it records such a change, the workflow service marks the
  `workspace.change.applied` payload `applying: true`. The flag is not stored;
  a change read back later is already in effect.
- The orchestrator subscribes to `workspace.change.applied` and
  `workspace.change.undone`. For a step update whose session settings changed,
  it applies the step's current settings through the existing
  `configure_session` path (`applyWorkflowSessionConfig`): an idle session
  changes at once, a stopped session stores them for its next start, and a
  session mid-turn takes them at its next `agent.ready` turn boundary, before
  any queued prompt.
- Once no affected session is still mid-turn, the orchestrator publishes
  `workspace.change.effective` with `workspace_id` and `change_id`. Sessions
  that wait are tracked in process; after a backend restart, launch applies
  the stored settings.
- The receipt shows `Applying` until `workspace.change.effective` arrives,
  then the ordinary applied state (AC-001.7). An effective event that arrives
  before the applied event is remembered, so the receipt never sticks.
- The configuration conversation keeps its Restart session control as the
  recovery tool for a stuck conversation
  ([configuration chat restart](../requirements/configuration-chat-restart.md));
  it is not needed to apply changes.

## Today Inbox

- `apps/web/src/today-inbox-route.tsx` owns Home. The board lives at
  `/board`. Explicit board selections on legacy root links still open Board.
- `Needs you` merges clarifications, PR attention, failed tasks, assistant
  holds and task links oldest first (AC-002.2, AC-002.3). Today reads
  workspace tasks in pages of 100 and deduplicates by ID.
- The shell loads workspace holds and refreshes failures when the dedicated
  Inbox is absent. For the Today badge, `GET /api/v1/workspaces/:id/tasks/attention`
  checks workspace access and returns blocked and permission task IDs.
  It excludes archived, ephemeral and non-board tasks and reads pending
  actions only for input-capable sessions. Both views skip tasks represented
  by a dedicated row and defer clarification visibility to the Inbox.
  Both coalesce invalidations during reads. The separate Inbox badge
  counts only clarification and PR attention.
- The 24-hour Done window uses the task update timestamp and refreshes every
  30 seconds. Rows approaching the viewport load the newest agent reply from
  the latest 20 messages. The task description supplies the fallback.
- The composer docks at the bottom of the inbox. Sending opens the assistant
  thread as a right-side panel on desktop (inbox stays visible and
  interactive) and as a full-height sheet on phone. The thread panel is owned
  by the shell, so it survives navigation between inbox, board, and tasks.
- Empty workspace: starter prompts are built client-side from connected
  repositories and the default workflow's first stage name (AC-002.6).

## Goal-to-task resolution

- A `create_task_from_goal` Core tool resolves repository (explicit mention,
  else last used in workspace, else the single connected repository), workflow
  (most recently used visible workflow, then the first), and agent profile
  (workspace default). It returns
  `ambiguous` with candidates instead of guessing when two or more
  repositories tie (AC-002.5).
- The assistant keeps the task card outside collapsed tool groups and
  renders each resolved choice as a chip. The workflow chip opens the change-workflow
  dialog and the change is journaled as `task.workflow`. The task starts its
  agent on creation, so the repository and agent chips are read-only: changing
  either after the agent has started cannot be undone cleanly (user decision,
  2026-12-11).

## Task Thread

- `apps/web/src/task-detail-route.tsx` renders `TaskThread`, replacing
  `TaskLayout`'s Dockview tree. One column, max prose measure 72ch:
  1. Header: title, outcome state, one-sentence summary, stage chip (opens the
     stage overlay), linked pull requests and merge requests. For a single
     repository, link its published branch when the remote matches the
     provider identity and the branch tracks the same name on origin.
  2. Pinned decisions: open clarifications and holds for this task.
  3. Thread: the existing session transcript, with tool calls folded into one
     activity line per agent turn, and verification artifacts (rich output,
     walkthroughs, check results, preview URLs) rendered as cards in order.
     A single plain-label HTTP(S) link in its own agent paragraph shows
     the destination host without fetching or embedding external content.
     Inline citations and links containing credentials keep normal formatting.
  4. Composer, which messages the task's agent.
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

- The replacement world is chosen through a recorded Impeccable direction
  round before UI implementation and written to `DESIGN.md` and the
  `apps/packages/theme` tokens. This design fixes only the contracts the
  requirements name: one reserved attention role for `Needs you`, status =
  color + icon + label, 72ch prose measure, monospace limited to branch, commit,
  and PR identifiers.

## Default navigation

The default desktop kanban rail shows Today with its attention count,
Board, active tasks and System Setup. New Task and Assistant are actions.
Integrations remains collapsed by default for access to provider and plugin
destinations. The Today header links to the full Inbox.

The user service marks a new or reset workspace layout with
`use_default_visibility`. The desktop projection hides the separate Inbox,
Coordinators, Automations and Canvases rows, while Office, the phone menu
and a selected Threads home keep their existing navigation. A saved layout
clears the marker and uses explicit visibility on all surfaces. The revision
still advances on reset so stale writes cannot overwrite a newer choice.

## Assistant panel

- `AssistantHost` (`apps/web/components/assistant/`) replaces
  `ConfigChatProvider` and `QuickChatProvider` in the shell. It owns which
  conversation holds the one assistant panel and keeps quick-chat sessions
  subscribed while the panel is closed.
- `AssistantPanel` wraps the page beside the rail in a `RightSidePanel`
  (`fluid` sizing, full-screen below the phone breakpoint) with one persisted
  width. Assistant and task panels each start at 440px and remember their
  sizes independently. The shell keeps the Assistant open across routes.
- Conversations are surfaces that portal into the panel through
  `useAssistantPanelSurface`: quick chat (including configuration
  conversations) and the coordinator copilot. At most one surface owns the
  panel; showing one closes the other through that surface's own close path.
  Each surface handles Escape itself, since React events follow the portal's
  owner rather than the panel frame.
- Settings no longer carries a floating configuration popover. Its header
  button opens the assistant on the workspace's configuration conversation;
  a bar above that conversation offers Restart session for recovery.

## Phone composition

- Inbox: top bar (workspace, overflow), grouped list as the single scroll
  owner, bottom composer clearing `env(safe-area-inset-bottom)`.
- Assistant thread and Task Thread: full-height sheets/routes with a fixed
  header, one scroll body, and a bottom composer.
- Board: one stage column at a time with a stage switcher, reusing
  `apps/web/components/kanban/mobile-column-tabs.tsx`.
- Overlays: inset bottom drawers. Shared Zustand slices and WebSocket
  subscriptions; only presentation branches on `useResponsiveBreakpoint`.

## Failure and recovery

- Undo conflict: `409` with the blocking change; receipt stays `Applied` and
  shows the blocker.
- Hold confirm after the agent session ended: the action still executes and
  the result is posted to the thread as a system message.
- Assistant unavailable: inbox, board, overlays, and Task Thread headers keep
  working from stores; the composer shows a retry state.
- No `workspace.change.effective` within 30 seconds: the receipt says running
  sessions pick the change up after their current reply.

## Security

- Handler-level authorization equals HTTP API authorization for every tool.
- Hold execution uses the stored validated arguments, never re-generated ones.
- The change journal is append-only apart from the `status`/`undone_at`
  transition.

## Observability

- `workspace_change_total{kind,source,outcome}` with outcomes `applied`,
  `undone`, `undo_conflict`.
- `assistant_hold_total{tool,outcome}` and hold confirmation latency.
- `session_refresh_seconds` from change applied to refresh acknowledgement.

## Related decisions

- A new ADR is required before implementation: "User-parity assistant tools
  with journaled undo and irreversible-action holds". It records the rejected
  alternatives (withholding configuration tools from task agents; confirming
  every write).
- [ADR 0046: Settings Route Save Coordinator](../../../decisions/0046-settings-route-save-coordinator.md)
  continues to govern `/setup` form saves.
