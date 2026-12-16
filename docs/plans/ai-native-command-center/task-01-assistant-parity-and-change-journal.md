---
id: task-01-assistant-parity-and-change-journal
title: Assistant capability parity and change journal with undo
status: in_progress
wave: 1
depends_on: []
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-001.1
  - AC-TASKS-COMMAND-CENTER-001.2
  - AC-TASKS-COMMAND-CENTER-001.3
  - AC-TASKS-COMMAND-CENTER-001.4
  - AC-TASKS-COMMAND-CENTER-001.5
  - AC-TASKS-COMMAND-CENTER-001.8
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Work Order 01: Assistant capability parity and change journal with undo

## Summary

Every conversational entry point gets the configuration tool package, limited
by the user's permissions. Every reversible change is journaled and can be
undone from a receipt in the conversation.

## Scope

- Record the ADR "User-parity assistant tools with journaled undo and
  irreversible-action holds" (`/record decision`) before code.
- `ResolveBuiltinPackages`: add `PackageConfiguration` as `required` on
  user-messaged `SurfaceKanbanTask` and quick-chat sessions; ignore stored
  preferences that disable it.
- Handler authorization parity: each `config_*_handlers.go` mutation checks the
  same scope as its HTTP API equivalent and returns a plain-language
  permission error.
- `workspace_changes` migration, `changejournal` service, snapshot readers and
  restorers for workflow, workspace defaults, task fields, task stage.
- Route the matching configuration tool handlers and HTTP mutations through
  the journal.
- `POST .../changes/:id/undo`, `GET .../changes`, WS
  `workspace.change.applied` / `workspace.change.undone`.
- A `ChangeReceipt` web component rendered for journaled tool results in the
  existing quick-chat transcript (final styling arrives with work order 03).

## Exclusions

- Irreversible holds and session refresh (work order 02).
- Inbox, Task Thread, overlays (04, 05, 06).

## Implementation acceptance conditions

1. A quick-chat session and a task session can both update a workflow through
   the configuration tools for a user with workspace-manage permission, and
   both are refused for a user without it.
2. Every journaled change can be undone once; undo after a later change to the
   same resource returns `409` naming that change.
3. The change list endpoint returns changes newest first with session links.

## Verification commands

```bash
make -C apps/backend test
make -C apps/backend lint
cd apps && pnpm --filter @kandev/web test -- change-receipt
```

## Likely files and dependencies

- `apps/backend/internal/agent/mcpconfig/builtin_policy.go`
- `apps/backend/internal/mcp/handlers/config_workflow_handlers.go`, `config_agent_handlers.go`, `config_task_handlers.go`
- `apps/backend/internal/db/` (migration), new `apps/backend/internal/changejournal/`
- `apps/web/components/quick-chat/` (receipt rendering)

## Results

Slice 1 (capability parity):

- ADR `docs/decisions/2026-12-10-user-parity-assistant-tools.md` (proposed).
- Configuration is a catalog-required package on `kanban-task`
  (`RequiredSurfaces`); `ResolveBuiltinPackages` resolves required packages
  generically and ignores stored Configuration choices. Persisted manifests with
  the legacy `task` origin stay valid.
- `list_repositories_kandev` and `update_task_state_kandev` register on task
  sessions.
- Settings UI shows Configuration as Required in task and workspace scopes;
  `builtin-mcp-management` requirements, design, and public docs updated.
- Verified: `internal/mcp/...`, `internal/agent/mcpconfig`, `internal/sysprompt`
  Go tests; web unit tests for `components/mcp` and manifest validation; i18n
  check. Built-in MCP E2E specs migrated from Configuration to Diagnostics.

Slice 2 (change journal and undo) implemented:

- `workspace_changes` in the workflow store; the workflow controller journals
  step create, update, and reorder from every entry point. Inverses and
  content-based conflict detection follow the system design.
- `GET /api/v1/workspaces/:id/changes`,
  `POST /api/v1/workspaces/:id/changes/:changeId/undo` (`409
  change_conflict` with `blocking_change`), and the WS events
  `workspace.change.applied` / `workspace.change.undone`.
- Web: `workspaceChanges` slice keyed by session, WS handler, undo API client,
  `useUndoWorkspaceChange`, and `ChangeReceipts` above the Quick Chat
  composer, with copy in every locale.
- Verified: `internal/workflow/...`, `internal/mcp/...`,
  `internal/gateway/websocket`, `internal/persistence/storeconformance`
  (SQLite; v0.93.0 upgrade manifest lists the new table), `sqlguard`; web
  vitest for quick-chat, ws, state, and the API client; `tsc`; i18n check.
- Not verified locally: PostgreSQL conformance (no DSN), E2E (host git 2.25
  lacks `init -b`, no Docker), and `internal/backendapp` tests that need
  `git init -b`.

The change history view (AC-001.8 UI) moved to work order 04, because
AC-001.8 requires it to be reachable from the Today Inbox; this work order
ships its `GET /workspaces/:id/changes` endpoint. Delete step stays
unjournaled until work order 02 classifies it as irreversible.

Task edits now journal changed titles, descriptions, priorities and states
from the write transaction. Assistant moves within a workflow record their
source and destination stages. Undo preserves unrelated field edits and
refuses stale stage or workflow changes. Chromium verified two successive
renames, conflict feedback, reverse-order undo across a reload and a stage
move followed by undo.

Attended agent profile edits now share a receipt path for display name,
model, fallback settings, enabled state, indexing, approval, CLI passthrough
and Cursor MCP switches. The journal contains changed preferences and the
profile name. Undo rechecks organization permissions, rejects conflicting
values and uses a conditional database write. Tests cover duplicate writes,
permission loss, conflict resolution, later edits to unrelated fields,
and stale full-row and enabled-only writes.

Chromium changed the name through the settings catalog and the model through
the profile tool, reloaded the task and restored each field independently.
MCP server documents, command prefixes, provider configuration, environment
variables and arbitrary configuration maps are outside this receipt format.

MCP switch-only edits preserve the server document on undo. Chromium
verified that a settings catalog edit could be undone after a reload.
Workflow metadata changes use a versioned write. The receipt includes only
the name, description, prompt and agent profile fields that changed. Undo
checks workspace authority and refuses to overwrite a later edit to those
fields. Unrelated edits survive.

The configuration and task surfaces expose the same repository comparison
base tool. Service tests verified same-branch removal and restoration of a
provider target, the manual override flag, preservation of unrelated
metadata, rejection of stale undo and a second push to the live tracker.

Chromium verified a workflow rename and description change through the
workflow tool followed by a prompt edit through the settings catalog.
Both receipts survived a reload. Undoing the first preserved the later
prompt. Undoing the second restored the empty prompt. Service tests also
covered no-op updates, stale undo and cross-workspace refusal.

Chromium changed the comparison base from main to release/comparison
through the configuration conversation. After a reload, Undo restored
main on the same attachment, verified through the task API.

An agent's MCP capability switch has its own receipt, separate from a
profile's MCP server settings. Undo checks the caller's permission and the
stored switch and uses a conditional agent update. It preserves the agent's
current configuration path and keeps the path out of history.

The generic settings API and manual default agent picker use the same
workspace service journal. Chromium changed the default via MCP, reloaded
the thread, clicked Undo and read the restored selection from the API.
Two independent SQLite connections verified that a concurrent description
edit survives and a competing default change prevents a stale receipt.
Explicit version checks still reject all intervening saves.

A workspace receipt now records only changed fields among the workspace
name, description, default executor, environment, task agent and configuration
agent. The old single-agent snapshot still decodes. Service tests cover
clearing several defaults together, preserving a later edit to an unchanged
field and refusing an entire undo when one changed field conflicts.
Chromium verified a mixed settings request, both saved and displayed values,
a reload and one Undo restoring the three original settings.

An assistant dependency add or removal records the directed task pair
and both titles. The exact relation commands guard both task versions
and skip duplicates. The inverse requires access to both tasks, checks
the workflow, retains other predecessors and refuses a new cycle.
A newer applied change to the same pair blocks an earlier undo.
Desktop and mobile Chromium verified add and removal retries, the newer
receipt in conflict feedback, and undo in reverse order across reload.
An unrelated manual dependency survived both operations. The full MCP
handler suite verified that initial blockers on new child tasks still use
the creation path without the explicit dependency tool's self-task rule.

Repository set name and description edits now apply directly with one
receipt for the normalized changes. Undo checks workspace management,
compares the edited fields and writes against the observed row version.
It preserves unrelated edits and saved branch selections. Requests that
replace members still require one confirmation for the entire patch.
Service tests verified no-op suppression, foreign workspace rejection,
preservation of independent changes, and refusal to partially restore a
mixed edit after a conflict. Desktop and mobile Chromium verified both
paths, including reload and undo with a saved base branch. All 26 cases
in the task thread assistant parity suite passed. Targeted Go tests,
Go and web lint, type checks, localization and docs validation passed.

Personal preference updates use the existing caller-scoped settings
validator and revision checks. Each successful assistant edit stores
only changed prior values and a digest of the corresponding new values
in the account store. The inverse is committed with the write, consumed
with the restore and removed on account deletion. The shared receipt
references an opaque edit ID. The update tool returns accepted keys and
the timestamp without returning unrelated preferences.

The 81 writable preference descriptors were checked against the update
DTO and persisted JSON. The color patch maps to the stored task colors.
The sidebar layout operation and its discovery path both accept one
workspace patch. Reject duplicate aliases. Compare the target workspace
layout separately and advance its revision on restoration. Other nested
collections use a whole-field conflict check. The field inventory check
does not constitute individual browser tests for all 81 preferences.
All 28 desktop and mobile task thread parity cases passed. A mixed
preference edit took effect without confirmation. History omitted its
private value, and undo worked after reload. SQLite and isolated
PostgreSQL 16.2 passed replay, conflict, layout isolation and restore
tests with race detection. Three concurrent PostgreSQL runs each
consumed the inverse once across two connections. SQL guard and the
race-enabled store conformance suite passed. Web and Go lint, type
checks, localization and documentation checks passed.

Integration defaults use conditional single-column writes. Bind Jira
project and Linear team edits to their workspace connection, and Sentry
renames to their instance. Recheck management permission, connection
identity and the current value before undo. No connection secret or URL
is part of the receipt. GitHub preset-only edits restore changed preset
collections independently of scope. Keep the inverse in the journal and
omit both preset snapshots from public JSON. Saved presets accept an
array, and null clears the default queries.
SQLite and isolated PostgreSQL 16.2 passed the three provider default
tests, including workspace checks, undo and later edits. Desktop and
mobile Chromium verified Linear team edits with credentials retained and
GitHub preset undo with query contents absent from history. The settings
catalog generator check, web and Go lint, type checks, locales and docs
validation passed.

Utility agent names and descriptions and editor names use
`settings.metadata`. Notification provider names use `notification.name`
with private snapshots. Recheck authority and provider ownership on undo.
Compare the changed fields and bind the latest version at write time.
Metadata-only edits preserve unavailable utility profile bindings.
SQLite and PostgreSQL 16.2 passed rename, stale write and undo checks.

All 32 assistant parity cases passed across desktop and mobile Chromium
on 2026-12-16. Both database engines verified that the public notification
receipt omits the private owner and name snapshots. Go lint, web lint,
type checks, locale checks and all 15 hold label tests passed.

All six attended content tools now record writes. Undo removes a new
plan, walkthrough or handoff document, or restores the previous version.
The handler tests cover exact edits, revision recovery, newer writes,
plan feedback, workspace boundaries and handoff identity. All 26 selected
handler tests passed. Desktop and mobile Chromium verified plan Undo
after reload and checked that workspace history excludes both bodies.

The action audit ran 25 additional tests across five Go packages.
They cover one-shot title claims, manual renames, field and dependency
edits, comparison bases, workflow metadata, step creation, editing,
reordering, stage moves, workflow moves and single-use Undo. The
deferred launch prompt is written separately before the field update.
Its prior value is missing from Undo. Protect the pending launch and
its private prompt when addressing this gap.

A further 257 MCP handler tests passed for goal resolution, task creation,
deferred launches, session activity, permission decisions, transfers,
canvas, review and coordinator proposals. These checks exercise existing
routing and authorization. The action classification audit remains open.
All 34 assistant parity cases passed across desktop and mobile Chromium.
Go and web lint, web type checks and SQL guard passed. SQLite and
PostgreSQL 16.2 rejected stale writes and guarded deletion of changed
plans and documents with a version conflict.
The race-enabled store conformance suite passed on the final code.

Pending launch prompts now use the same field transaction and receipt
as assistant task edits. Read the launch under the task lock with exact
JSON numbers. Restore the original top-level and nested prompt values
only while the launch digest matches and no session exists. History
exposes a prompt-change flag and excludes the prompt and digest.

SQLite and PostgreSQL 16.2 verified an absent top-level prompt, a
different nested prompt, exact large integers, rollback on conflict
and a consumed launch. Handler tests cover prompt-only edits, a mixed
rename, redaction and refusal after session creation. Desktop and mobile
Chromium exercised a dependency-blocked task, a mixed edit, history
redaction and Undo after reload.

The final 24 focused Go tests include the external MCP viewer denial.
SQL guard, race-enabled store conformance, six web store tests, Go
and web lint, type checks and localization passed. Another 47 tests
covered single-use clarification claims, external session controls,
caller-bound permission decisions and outcome reports, transfer
authorization and replay, review clearing and coordinator policy.
Work order 02 covers confirmation before an attended cross-workspace
transfer and preserves actor-bound retries.
All 36 assistant parity cases passed on desktop and mobile Chromium.

Attended review publication now writes the completed run, findings
and superseded anchors in one transaction. The private snapshot contains
only displaced findings and the identity and digest needed to restore
the batch. Public history shows task title and count. Undo rechecks
task write authority and placement, compares the complete stored
review and restores prior IDs, timestamps and human decisions. The
task-scoped event refreshes connected clients without a page reload.

The selected Go suites passed 57 handler, service and server tests and
15 storage tests. SQLite and PostgreSQL 16.2 covered insert rollback,
workflow mismatch, exact restoration and refusal after dismissal.
All 28 selected web tests, type checks, localization and lint passed.
The full MCP handler and server suites passed 1,419 top-level tests.
SQL guard and race-enabled store conformance passed. All 38 desktop
and mobile Chromium assistant parity cases passed, including review
redaction and restoration after reload.

Canvas state changes and receipts now commit in one transaction. Public
history identifies the canvas by title and omits the key and data.
Undo checks task and session placement, current write access, release
and grant authority, and the individual key revision. A new key becomes
a tombstone on Undo. A later write to another key remains intact.

SQLite and PostgreSQL 16.2 verified rollback without a receipt, private
history, creation, restoration and conflicts after a same-value save
or archival. SQL guard passed, as did six web store and Undo tests
and the localization checks.

Desktop and mobile Chromium exercised a real task agent state write,
a reload, Undo and history redaction. The plugin state and instance,
workflow repository, service and model, and canvas package suites passed.
Go lint, scoped web lint and the fast web type check passed.

Record deferred agent moves in the initiating conversation once the
destination commits. Resolve the sender from the trusted MCP principal
at dispatch. Check the sender's workspace again at turn end. Reuse
the stage and workflow receipts and guard new inverses with the exact
transition ID under the task lock. Older receipts without that ID
retain their placement check.

Desktop and mobile Chromium verified that a running agent can schedule
its own move, that no receipt appears while the turn is open, and that
one receipt survives reload and restores the original stage. The
cross-task attribution test compared the recorded ID to the committed
transition and checked the caller session. PostgreSQL also exercised
a concurrent departure and return while Undo waited on the task lock.

The three focused Go suites passed 55 tests. The storage run passed
22 tests, SQL guard and race-enabled store conformance with SQLite
and isolated PostgreSQL 16.2. All 44 desktop and mobile assistant parity
tests passed. Go lint, scoped web lint, fast type checking, specification
and public documentation validation passed.

Step completion now requires the server-bound task, session and
workspace and current task write access before reading a prior outcome,
claiming a signal or publishing an event. The dispatch test verifies
rejection without a principal, with an unrelated task, session or
workspace, and with viewer access. Rejections leave no signal or event.
The full MCP handler and server suites passed 1,421 top-level tests.
Scoped Go lint passed.

### Session sender checks

Peer messages, additional sessions and child stops verify the sender
against the principal at dispatch. A task session must still belong to
the caller task in its workspace. The four desktop message attribution
cases passed, including cross-task delivery, self-send rejection,
unknown targets and preservation of literal system tags. Explicit
interrupts use the confirmation path in work order 02.

Correlated parent answers target the original asking session, even if
another session is primary. An explicit mismatch leaves the question
pending. Desktop and mobile autopilot scenarios verified child resumption
and waiting indicators. A queued question reached the busy parent after
its turn ended.

The combined peer interrupt and parent reply run passed 1,426 top-level
MCP handler and server tests and scoped Go lint. The two-session test
verified that only the asking session received the answer.

### Concurrent parent answers and clarification ownership

Two replies can both observe a pending question before delivery. Serialize
the claim with the conversation revision. Compare the child task, parent,
session, question version and pending state before committing an answer.
Only the winner dispatches. A failed delivery releases only its own claim.
The transaction returns a conversation receipt for each committed change.

SQLite and PostgreSQL 16.2 tests exercised simultaneous claims, reparenting,
release, retry and a stale release after a new answer. The handler test
synchronized two senders after validation and observed one launch and one
already-answered result. A separate dispatch test rejected a foreign task,
a foreign session and a missing principal before asking or pausing.

The pending-question and answer actions enforce transport ownership
during dispatch. A task conversation cannot claim an operator answer.
External MCP retains caller visibility checks. Automation retains its
workspace filter and self-exclusion. Native cancellation also requires
the trusted internal call and matching execution session.

All 1,429 top-level MCP handler and server tests passed, including
failed delivery followed by a successful retry. Six Chromium desktop
and phone cases verified user clarification, timeout recovery and
autopilot question delivery. Scoped Go lint, SQL guard and race-enabled
store conformance passed with SQLite and isolated PostgreSQL 16.2.

### Personal preferences and runtime profile coverage

The SQLite settings adapter exercised 46 scalar preferences, 21 collection
patches and two groups of three view fields. Comparing the tested keys to
the discovery contract accounts for all 73 writable personal preferences.
The conversation workspace selects sidebar views, active view and draft
without changing the user's startup workspace. Tests checked the other
workspace before and after Undo and rejected a conflicting workspace.

Retain eight obsolete preferences for compatibility reads. Refuse the
whole assistant update if it names one, including qualified keys. Desktop
and mobile Chromium verified rejection of a mixed patch, one receipt for
a subsequent valid change, private history and Undo after reload.

The runtime registry adds six agent routing fields to the default profile
descriptor. Both backend handlers held each mixed rename and routing edit
without disclosing the value. The direct handler now resolves
qualified keys before DTO decoding and rejects duplicate aliases and
invalid nulls. A SQLite replay test verified the rename and all six
fields after approval. The external compatibility tool retains its
limited argument schema.

Desktop and mobile Chromium exercised the generic settings tool with
qualified MCP selection keys, a private launch command and a rename.
The card omitted private values. API reads verified the approved
selection. The mobile run used a temporary mobile test filename because
the default mobile project excludes the configuration suite. The 316
profile and provider tests and 15 lifecycle tests passed. These checks
do not launch an external provider with the newly approved profile.

### Approval through launch and coordinator decisions

The qualified profile replay case now keeps one lifecycle manager alive
across confirmation. It resolves the old settings before approval and the
new model and MCP selection afterward. The logical grade resolver reads
the approved grade from the same SQLite store. Without a secret store,
launch fails before executor creation. With a fixture secret, a second
session reaches the standalone executor with the expected profile,
gateway address, authorization header and key environment variable.
Capture stops at CreateInstance, before starting a process or contacting
an external provider.

The coordinator suite passed 1,132 top-level tests without skips with
SQLite and an isolated PostgreSQL 16.16 instance. Manager approval checks
workspace management and policy. Resume and message revalidate their
targets. Move rejects an unapproved agent start. Improvement approval
only stages the change and application checks for later edits. Automatic
approval is restricted to eligible create-task proposals without agent
start. Coverage includes a revoked authorizer, a policy downgrade, pause
during the claim, competing decisions and the daily limit.

### Generic task and workflow settings

The generic settings adapter assigns the target step ID after decoding
the patch. The step decoder replaces the request, including any ID set
before decoding. Task edits enable the same journal path as the direct
task tool. Resource checks resolve the stored workspace independently of
the optional selector and compare it with the calling conversation.

The SQLite adapter test covers all 29 task, workflow, step and workspace
fields, receipt attribution and Undo. Cross-workspace attempts fail with
an omitted selector, a conflicting selector or the caller's own selector.
Two shuffled runs of 68 selected tests, SQL guard and scoped Go lint passed.

When a step update displaces a start, retain its ID in the existing
snapshot. Undo checks the edited row version and restores both steps in
one transaction. A missing prior step rolls back the entire change.
Only its start flag and modification time change, preserving unrelated
edits. SQLite and PostgreSQL 16.16 covered successful restoration,
rollback and stale versions. Older receipts lack the displaced ID.

### Undo creation of a starting stage

A create receipt now keeps the displaced starting stage ID. Its inverse
checks for assigned and queued tasks, participants, incoming transitions,
pull sources and session targets under the workspace lock. It deletes
only the observed version and restores the previous selection in the
same transaction. A failed restoration rolls back the deletion. Existing
receipts without a displaced ID cannot reconstruct an earlier selection.

The HTTP undo route publishes the removed or edited stage, then the
current row of the restored start. Tests verify that both events carry
the expected IDs and that the latter includes a subsequent rename.

All 301 tests in the workflow repository, controller, handlers and
service packages passed with race detection and no skips. SQLite and
isolated PostgreSQL 16.16 exercised assignment, queueing, participants
and rollback when the former start is missing. SQL guard and scoped
Go lint passed.

### Workflow edits across conversations

Desktop and mobile Chromium ran the same pair of requests from Today,
Board and Task Thread in `today/goal-task.spec.ts`. One settings patch
renamed a workflow and changed its description. The second request
proposed creating a workflow. All six cases verified the stored patch,
restored both fields from one receipt while the proposal was still
pending and checked that only approval created the new workflow.

`TestConversationWorkflowPermission` dispatches direct workflow and
generic settings edits on the task and configuration surfaces. A viewer
gets a workspace management permission error without changing the row.
The owner succeeds and the requesting conversation has one receipt.
The browser cases use local operator access. The role checks run at
the registered MCP dispatcher.

### Scoped settings denials and independent Undo

Both MCP surfaces report the missing permission for eight representative
resource types. A viewer cannot create a hold or expose private input.
Hidden and missing workspace IDs return the same response. Check task
write access before looking up the destination or queueing a move.
All four combinations of idle or running tasks and current or different
stages reject viewers. The task location and pending queue stay unchanged.

Desktop and mobile Chromium covered Today, Board and Task Thread. Each
conversation changed a workspace description and default profile, a task
title and a personal preference. Six cases verified three independent
receipts, redaction of the preference and stored state after each Undo.

### Shared change history

The authenticated browser test uses two distinct accounts and a shared
workspace. The viewer sees another member's stage creation and receives a
permission explanation after trying Undo. The API returns 403 and keeps
the stage and receipt intact. The owner sees their own attribution and
can still undo the original change. Desktop Chrome and mobile Chrome
passed against a local backend with authentication enabled.

The handler test checks refusal without an Undo event and a subsequent
successful inverse. The client test distinguishes a denial from a server
failure. The localized history and receipt labels passed the locale
checks, full web type check and lint.

### Shared conversations and queued prompts

Resolve the sender from the active server-side turn. With no recorded
turn sender, use the session actor. Reject invalid identities and lookup
failures. Keep executor ownership independent. Stamp queue messages on
admission and edit, and keep messages from different actors separate.

All 14 authenticated desktop and phone cases passed. They cover a
collaborator starting a task, following up immediately or through the
queue in an owner's thread, and using Today, Board and Configuration.
The collaborator cannot change the workspace workflow. Personal settings
and Undo affect the sender's account. The shared history case also checks
the actor label and the viewer's denied Undo.
