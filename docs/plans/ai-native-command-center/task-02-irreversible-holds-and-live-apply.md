---
id: task-02-irreversible-holds-and-live-apply
title: Irreversible action holds and live application of changes
status: in_progress
wave: 2
depends_on:
  - task-01-assistant-parity-and-change-journal
plan: plan.md
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
acceptance_criteria:
  - AC-TASKS-COMMAND-CENTER-001.6
  - AC-TASKS-COMMAND-CENTER-001.7
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
---

# Work Order 02: Irreversible action holds and live application of changes

## Summary

Every MCP tool declares an effect class. Irreversible calls are held until the
user confirms them. Changes reach running sessions without a manual restart.

## Scope

- Effect class (`read` / `reversible` / `irreversible`) on every tool in
  `apps/backend/internal/mcp/server/builtin_registration.go`; startup fails for
  an unclassed tool. Mutating tools with no journal restorer are
  `irreversible`.
- `assistant_holds` migration; hold creation in the tool dispatch path;
  `POST .../holds/:id/confirm` and `.../cancel` (idempotent, authz re-checked,
  stored arguments executed exactly); result delivery to the waiting turn.
  Reuse the shape of `coordinator_propose.go` where it fits.
- Apply edited step session settings (`configure_session`) to sessions
  already in the step on `workspace.change.applied`;
  `workspace.change.effective` acknowledgement; receipt `Applying` to
  `Applied`.
- Keep the configuration conversation's Restart session control as a recovery
  tool; it is no longer presented as the way to apply changes.
- `ConfirmationCard` web component in the existing transcript.

## ASCII UI preview

See [plan.md UI-04](plan.md#ui-04-receipt-and-hold-states-inline-in-any-conversation).

```text
+---------------------------+
| CONFIRM  Merge PR #412    |
| Billing CSV into main.    |
| Can't be undone here.     |
| [Cancel]       [Confirm]  |
+---------------------------+
```

## Exclusions

- Showing holds in the Today Inbox (work order 04).

## Implementation acceptance conditions

1. A merge or delete requested by the assistant does nothing until confirmed;
   double confirm executes once; cancel delivers a cancellation to the agent.
2. A step's model setting changed from one conversation takes effect in an
   idle session already in that step without a restart, and the receipt reads
   `Applied` only after the acknowledgement.

## Verification commands

```bash
make -C apps/backend test
make -C apps/backend lint
cd apps && pnpm --filter @kandev/web test -- confirmation-card
cd apps/web && pnpm e2e:run --host -- config-management.spec.ts -g "task listing, movement"
```

## Likely files and dependencies

- `apps/backend/internal/mcp/server/builtin_registration.go`
- `apps/backend/internal/mcp/handlers/coordinator_propose.go` (reference)
- `apps/backend/internal/orchestrator/workflow_session_config.go`
- `apps/web/components/quick-chat/change-receipts.tsx`

## Results

Slice 1 (backend holds) is done: effect classes on every guarded MCP action
with a startup panic for unclassed actions, `assistant_holds` in the workflow
store, hold creation for attended conversations, list/confirm/cancel routes,
exactly-once execution through the guarded dispatcher, outcome delivery as a
queued session message, and hold events. Verified with
`go test -trimpath ./internal/mcp/... ./internal/workflow/...
./internal/gateway/websocket/ ./internal/persistence/requiredstores/
./internal/persistence/storeconformance/`.

Slice 2 (web): `ConfirmationCard` renders a held action with its localized
action name, the affected objects, Cancel, and Confirm, then the outcome. Open
holds load from `GET /workspaces/:id/holds?status=held` and stay live through
`assistant.hold.created` and `assistant.hold.updated`; a resolved hold never
reopens from a late event. Cards appear under the receipts in the assistant
conversation that held them and in the Today Inbox `Needs you` list.

Slice 3 (live apply): scoped to what can change a running session. Assistant
tools read live state, so only a `workflow_step.update` that changes the
step's `configure_session` action needs applying. Such a change is published
with `applying: true`; the orchestrator applies the step's settings to each
task's original session in the step (idle at once, stopped on next start,
mid-turn at the next `agent.ready`), then publishes
`workspace.change.effective`. The receipt shows `Applying` until then, and
after 30 seconds says running sessions pick it up after their current reply.
The configuration conversation's Restart session control stays as the
recovery tool of `configuration-chat-restart.md`; only the "restart to apply
changes" framing was removed. Verified with
`go test -trimpath ./internal/orchestrator/ ./internal/workflow/...
./internal/gateway/websocket/ ./internal/mcp/...` and the workspace-changes
slice and receipt vitest suites.

The configuration MCP task lifecycle test in `config-management.spec.ts`
now checks that the task still exists while its deletion is held, clicks
Confirm in Today, and checks the card disappears and the task is gone.
The Chromium run passed. Backend tests in `assistant_holds_test.go` cover
repeat confirmation, cancellation and cross-workspace denial.

Dedicated executor profile creation and update tools now wait for confirmation
and check the previewed version. Chromium verified that the profile did not
exist until confirmation in Today and that deletion still required approval.
The generic settings adapter validates and authorizes both executor
resource types before creating a hold. Repository tests verified stale
executor updates cannot replace newer writes. Chromium verified the generic
settings tool left the old profile name intact until the user approved the
new name in Today. Access changes show the requested visibility without
the owner ID. A shared owner reads back as null. Configuration edits keep
operator-managed settings and reject direct changes to them. The generic
adapter checks the version that supplied those settings when the caller
has no reviewed version. The dedicated list and profile tools hide literal
environment values and omit operator settings from the profile response.

The plugin RPC test exercised a read-only tool, an unannotated
write, rejection after a policy change and replay of the original arguments.
In `today/plugin-approval.spec.ts`, desktop and mobile Chromium each
invoked the installed fixture plugin from Today, Board and Task Thread.
The plugin recorded the read immediately. Neither the card nor the public
hold list exposed the report body. The write reached the plugin only on
approval, with the original workspace, task, session and report body.
The backend tests check that scripts and plugin arguments stay out of public
hold representations. The workflow database retains the private request while the
hold is pending or executing. New terminal transitions clear it atomically.

MCP server replacements through the dedicated tool and settings catalog
require approval of the entire edit. The card lists server names and
switch intent. Confirmation rejects stale documents, including concurrent
creation of a previously absent configuration. Switch-only edits support
undo without storing the server document in the journal. The settings
catalog lists profiles that support MCP. The dedicated tool and catalog
return server names, types and modes and reject replay of these redacted
summaries. A path clear travels through the dedicated tool as an explicit
empty string and through settings as a nullable field.

`TestProfileSettingsParity` exercises the composed agent catalog against
both databases. A concrete profile rejects dynamic candidates before
applying any sibling edits. A stale dynamic revision cannot rename its
parent. Agent lists and individual profile responses redact environment
values and provider key references. Generic reads distinguish a cleared
provider reference from a configured one.

Two shuffled runs of the targeted suite passed across six backend
packages, including the task-session and external question transport
fixtures. Desktop Chromium verified agent, profile and executor changes,
task listing, movement, archive and deletion. Both desktop and mobile
verified workflow Undo after a reload.

Profile updates through either handler require catalog authorization.
The dedicated MCP tool forwards name, model and automatic approval.
The general settings tool can combine preferences with a command prefix,
CLI flags or environment variables. Such edits wait for approval as one
request. Backend tests exercise permission loss, stale confirmation,
private arguments and the absence of partial preference receipts.
Provider credentials are outside the current profile settings catalog.

Chromium verified that a catalog edit combining a name and command prefix
left the name unchanged before confirmation. The card listed both fields
without the command. After confirmation, both saved values matched the
request and no partial preference receipt appeared.

Agent profile creation and MCP path edits wait for confirmation of the
complete request. The preview identifies the agent, new profile, supplied
setting names and any explicit automatic approval choice. Path edits
distinguish setting and clearing. Replay checks the parent agent revision
and current permission. The store rejects stale edits and stale profile
creation under the membership lock. The completion message for a new
profile includes its ID and name without private launch settings.

Chromium verified profile creation only after confirmation, independent
undo of the MCP support switch and cancellation of a private path change.
The cancellation card did not expose the proposed path and the stored
path remained unchanged.

Task archive in an attended conversation waits for confirmation because
it can stop sessions and release managed workspaces. Replay uses the
workspace-fenced archive path for the named task only. Already archived
tasks remain no-ops. Handler tests covered cross-workspace denial, replay
through the handoff service, duplicate requests and automation behavior.
Chromium confirmed the task was still active while the cleanup warning
was visible, then verified its removal after confirmation.

Attended folder, repository and branch attachment requires confirmation.
The dispatcher verifies the originating session, target task, workspace
and repository management access on preview and replay. Tests verified
that a changed folder symlink or repository default invalidates the
request. A fresh confirmation attached the requested folder or branch.

Desktop and mobile Chromium exercised both decision orders on an
explicit Worktree executor. The task kept one repository after cancellation
and exposed the new folder only after approval. An earlier run with an
unspecified executor failed to attach the folder. The materializer requires
a supported executor, so this check does not establish support for an
unspecified executor.

The provider-neutral review link tool and all three legacy actions use
the same confirmation boundary in attended conversations. Recheck the
caller session, task write scope, incoming repository and the specific
old and new links on replay. Existing links can still be removed after
the repository leaves the task. Automatic discovery is unchanged.
The external MCP tests exercise direct provider responses, including
compensation failures. The attended tests exercise deferred mutation,
cancellation and stale link rejection.

Desktop and mobile Chromium verified that the target kept GitLab !41
until the user confirmed the replacement from another task. The header
then showed !42. Renaming the target invalidated a subsequent unlink.
Both devices showed a warning after the card disappeared and retained !42.
An attended coordinator test also forced removal and rollback failures.
Both links remained visible to the provider and private error details
stayed out of the confirmation outcome.

The dedicated prompt tools and generic settings edits use confirmation
for organization-wide writes in attended conversations. The prompt text
stays out of the card and queued result. Agent edits check the original
prompt ID and timestamp before the store performs its conditional write.
External MCP clients keep the direct response contract.
Desktop and mobile Chromium verified a held creation, a stale settings
edit refused after a manual save, and a fresh confirmation after reload.
External MCP tests verified direct writes and preserved editor drafts.
The prompt service also rejected a different prompt with a reused name
and matching timestamp.

Automation creation and settings changes in attended conversations wait
for confirmation. The card shows the name, trigger type, requested state
and edited field names. The private call keeps the original instructions
and trigger configuration. The creation result returns only ID and name
to the conversation. The settings path rechecks authority, workspace,
parent and trigger versions. Conditional writes enforce those revisions
even if a second edit arrives after the confirmation check. Handler and
store tests cover cancellation, duplicate approval, revoked permissions,
cross-workspace rejection, conflicting edits and redaction.
Desktop and mobile Chromium passed all 14 Task Thread parity cases. The
automation scenario exercised creation, a stale trigger rejected after a
manual parent edit, approval after reload, disabling the rule and zero runs.
The automation, MCP handler and MCP server packages passed in full.

The settings catalog now includes retry policy, follow-up instructions,
continuation step and both end-of-PR actions. Creation and edit previews
identify the retry mode and requested PR actions. Delete includes a
warning about conversation and file loss. Tests cover the mixed edit,
stale and duplicate approvals and exact replay. SQLite and PostgreSQL
round trips cover all 19 definition fields, both trigger fields and both
shared prompt fields. Trigger filters stay private. Synced prompts are
read-only and a local override response omits the alternate version.

Review automation requests from attended sessions use one preview for
GitHub, GitLab and the provider-neutral tool. The original session and
task must still match. Each card identifies the affected reviews,
switches and provider-scoped prompt edits. Private snapshots compare
prompt hashes, target sets, heads and switch values before execution.
Each provider transaction verifies the selected rows again. A provider
failure can follow a successful write on another provider, so the failure
message directs users to check both before retrying. Tests cover
cancellation, duplicate approval, stale heads, stale switches and prompt
changes, including provider store rollback.
Desktop and mobile Chromium exercised the common tool on a linked GitLab
MR. The card showed both states. Auto-fix stayed off before confirmation
and turned on after a reload and approval. Auto-merge stayed off.

Workflow creation and portable imports now require confirmation in
attended sessions. The import preview and writer use the same name
selection, including hidden workflows and duplicate names in a document.
If every name is already present, the tool reports the skipped names
without a write. Otherwise the service rechecks the accepted names before
creating anything. Tests cover a conflicting manual creation, successful
retry with the remaining selection, cancellation, duplicate confirmation,
workspace scope and private descriptions.
All 18 desktop and mobile Chromium cases passed. The workflow journey
created one workflow, then imported a document containing that name and
one new name. Only the new workflow appeared after reload and approval.
Full handler and workflow service suites passed.

Repository settings use one hold for a mixed patch in an attended session.
Recheck the repository's actual workspace and management permissions,
then pass the reviewed timestamp to the existing conditional write for
both ordinary edits and secret binding replacements. Show the repository
and field labels without values. Validation of a remote URL alone stays
write-free. Tests covered workspace mismatch, permission denial, stale
confirmation, script and binding redaction, validation-only requests and
the existing checkout and remote URL handlers.
One desktop run timed out waiting for the repository card. Added a check
for the persisted, redacted hold before opening the thread. Two repeats
per device and all 20 cases in the final desktop and mobile run passed.
The original timeout was not reproduced. The complete MCP handler suite,
SQL guard and race-enabled store conformance suite passed with SQLite and
an isolated PostgreSQL 16.2 instance.

Custom repository scripts, repository sets and execution environments
use the versioned settings confirmation. The script preview identifies
its parent, and the set preview checks workspace membership and preserves
the proposed order. The Assistant can read and replace ordered
`repositories` with a base branch per member. A missing or empty branch
uses the task default. The compatibility `repository_ids` format clears
all saved branches. Preview distinguishes these effects and rejects mixed
formats, unknown members and invalid branches. Desktop and mobile
Chromium verified the legacy reset warning, the proposed branch after
reload and the saved branch only after approval. Only the worktree root is editable on a system environment.
The write predicate checks the approved resource and timestamp before
changing a row or replacing any set members.
Direct conditional write tests passed on SQLite and isolated PostgreSQL
16.2. Desktop and mobile browser tests verified that no changes were
applied before confirmation, private values stayed hidden, and approval
survived a reload. All 12 action label tests and full web lint passed.

Issue and review watches use one confirmation per patch. The card shows
the provider, watch ID, changed fields, dispatch state and cleanup policy.
It omits queries, filters and prompts. Recheck workspace management and
the configuration digest on approval. Ignore poll timestamps and transient
errors in the digest but use the latest row timestamp for the conditional
write. Handler tests exercise all seven watch types across Jira, Linear,
Sentry, GitHub and GitLab.
Desktop and mobile Chromium confirmed a Linear watch edit after reload
against the local provider fixture. SQL guard and conditional update
tests passed on SQLite and PostgreSQL 16.2. The race-enabled conformance
run encountered a full temporary volume in five SQLite sync scenarios.
All twelve scenarios in the affected workflow and prompt suites passed
on targeted rerun. Frontend lint, type checks, localization, 13 label
tests and backend lint passed.

GitHub discovery scope and task credential mode have effects outside
the settings document. Hold the entire patch in attended sessions,
including any preset changes. Display the proposed scope and credential
selection without preset contents. Check the workspace and permissions
again before applying. The transaction distinguishes missing defaults
from a saved row and rejects stale or deleted configurations.
Both databases passed GitHub first-write, conflicting version and deleted
row checks. SQL guard and race-enabled store conformance passed. A mixed
scope and preset patch stayed pending through reload until confirmed on
desktop and mobile. All 30 task thread assistant parity cases passed with
local test providers. No external provider configuration was changed.

The final five settings families cover 34 fields. Hold utility routing and
prompts, editor behavior, notification delivery, runtime overrides and
maintenance changes as one patch per target. Redact private fields in the
preview. Recheck permission and the reviewed state on confirmation, then
compare row versions, the stored override or the locked storage policy
at write time. Handler tests cover stale approvals, denial and replay.

Desktop and mobile Chromium verified a utility rename, profile binding
preservation and undo after reload. The same tests checked that the idle
threshold stayed unchanged until confirmation and that the maintenance
card explained permanent deletion. SQL guard and race-enabled store
conformance passed on SQLite and an isolated PostgreSQL 16.2 instance.

The 2026-12-16 live application review reproduced false acknowledgements
on a missing step, a failed idle model switch and a failed turn-boundary
switch. The orchestrator now distinguishes lookup errors from empty lists
and tracks each session until its own application succeeds. A failed
switch retries on the next ready event. An acknowledgement only releases
changes present at the start of the attempt. The workflow service retains
pending and failed results for history reads during the backend process.
The receipt displays an unconfirmed state even when a failure arrives first.

The focused Go run passed 50 tests, including list failure, missing step,
failed switches, retry and overlapping changes. Race-enabled journal
tests covered history reads and late failure events. Six web store tests,
type checks, localization, web lint and documentation validation passed.

Task deletion previews validate the cleanup mode and show whether to
retain files, remove a clean worktree, discard changes or proceed even
when changes cannot be checked. Confirmation rechecks the task title and
workspace and uses the workspace admission path for affected rows. Desktop
and mobile Chromium verified the task title and clean-worktree choice in
both Task Thread and Today, the intact task before approval and its removal
afterward. Dispatcher tests covered the other consent modes, cancellation,
invalid options, workspace mismatch and a renamed task.

Both walkthrough deletion actions and task plan deletion now require
approval of the current version. The stored request excludes content and
steps. The delete statement checks task ownership and the reviewed item,
including write and comment versions for plans. Old unversioned cards
require a fresh request. Both agent tools report pending approval until
the user decides. SQLite and PostgreSQL 16.2 verified stale walkthrough
and new-comment protection. SQL guard, race-enabled store conformance,
Go and web lint, type checks, all 16 preview label tests, localization
and documentation validation passed.

An attended task transfer now waits for confirmation in the source
workspace. Show the task and both workspace, workflow and step paths.
Explain that task history moves with the task. Recheck access and
placement and compare the displayed names and IDs at confirmation.
The transaction checks the reviewed step ID and name independently of
the original idempotency digest. An exact committed retry requires
current authority, returns the stored receipt and writes a replay audit.
External calls retain the existing transfer rules.

All 36 focused Go tests passed, including cancellation, double confirm,
renamed tasks, replaced steps, workspace mismatch and replay audit.
SQLite and PostgreSQL 16.2 verified the destination binding and retry
identity. All 23 selected web tests, web and Go lint, type checks and
locale validation passed.
SQL guard and race-enabled store conformance passed. All 18 desktop
and mobile Chromium cases passed across Today decisions and transfers.
The transfer case checks both paths in the thread, the source before
confirmation, the same task at the destination after confirmation in
Today and absence of the resolved decision after reload.

The four operator review commands share a dispatcher with the agent
publication tool. Classify run, cancel, finding status and clear as
`review_control`. Reject MCP execution and transport callers and check
task write access for operators. Clear deletes runs and findings in
one transaction. The refactor keeps the removed IDE review dialog out
of the Task Thread.

Attended canvas creation and publication require confirmation. Show
the task and canvas, plus version and requested permissions for a
release. Bind the originating execution and owner. Revalidate the
actual package against the preview digest, pending and active release,
placement and grants before artifact storage. Return only the fields
needed to continue authoring. A cancelled or stale request cannot publish.

All 1,420 top-level MCP handler and server tests passed. The backend
canvas tests covered changes to the package, grant generation, pending
release and workspace. Go lint, scoped web lint, fast type checking,
locale validation and 24 web tests passed. Four desktop and mobile
Chromium cases confirmed creation and publication, then undid a state
write after reload or verified that replacing the source before
confirmation left the release list empty. The fixture waits for the
confirmed response before modifying the scaffold. The race-enabled
store conformance suite passed with SQLite and PostgreSQL 16.2.

### Decision permissions

Confirming or cancelling an open hold sends a message to the originating
conversation. Check the workspace session prompt scope before changing
the hold. A viewer gets HTTP 403 and the hold stays open. Recheck the
individual action under the confirming identity during dispatch.

The plugin test verifies that a viewer can neither publish nor discard
a pending report. No decision message is queued. The owner can approve a
current request and a policy change still invalidates an older request.
The shared prompt test distinguishes a collaborator's ability to send
messages from the organization permission to edit a shared prompt.
The confirmation card test covers permission feedback and retry.
The receipt test checks pending, failed, confirmed and undone states
on a history row without a conversation subscription.

### Disconnect during confirmation

A committed claim owns execution and finalization. Read back each
committed transition even after a client disconnects. The regression
test cancels the request during guarded dispatch of a workflow stage
deletion. The stage is removed, the final status is confirmed, private
arguments are cleared and a second confirmation returns the stored
result without another message to the conversation.

### Child stops and additional sessions

In attended conversations, confirm the active sessions of a direct
child before stopping them. Recheck the selected sessions after waiting
for cancellation access. Confirm an extra launch against the caller
incarnation, target task, workflow and resolved agent profile version.
An explicit extra session preserves the workflow binding, so normal stage
advancement after the requesting turn leaves the decision usable.

Desktop and mobile Chromium verified both decisions across reload,
cancellation of the child alone and a second session using the reviewed
profile. The new session received the private prompt. The 25 web tests,
locale checks, scoped web lint and fast type checks passed.

The MCP handler and server suites passed 1,424 top-level tests. The
18 focused orchestrator tests passed, including replacement of a
reviewed session during cancellation. Scoped Go lint passed.

### Interrupting a child turn

Classify peer messages by delivery mode. An explicit parent interrupt
in an attended conversation waits for approval before queueing, claiming
a send operation or marking a parent question answered. Verify control
access, the sender incarnation, expanded message digest and target
session. Check the selected task, execution and turn again under the
cancellation lock before enqueueing. Keep ordinary queueing unchanged.

Desktop and mobile Chromium verified that the child kept working with
an empty queue across reload. Confirmation delivered the new instruction
to that session. The 34 focused orchestrator cases include a stale turn
and cancellation races. The 25 web tests, locale validation, scoped web
lint and fast type check passed.

### Workflow entry during service shutdown

The transition commits before the destination can start. Keep entry
asynchronous so a stream reader can still deliver responses. Legacy
turn completion, workflow engine entry and the implicit profile launch
share a service generation. The caller may disconnect after commit.
Service shutdown stops admission, cancels waits for session ownership
and joins the workers before stopping the scheduler and watcher. Nested
launches retain their original owner across a restart.

A step completion run logged 14 closed-database errors during test
teardown. The affected fixtures now wait for accepted entries before
closing SQLite. The expanded set of 88 orchestrator tests passed three
times with no closed-database errors. Tests covered shutdown under a
held session lock, restart, delayed delivery, profile reuse, queueing,
child completion and cancellation of the originating request.

### Undo of live step settings

Removing a newly added rule on Undo used to leave the edited model and
options in the session. Keep the original selections private to the
session and check route ownership and the session version on restore.
Keep later manual choices. Retire any pending acknowledgement before
restoring a prior rule so turn completion cannot revive an undone receipt.

SQLite regression cases exercise idle, busy and stopped sessions, a
later manual edit and a failed switch followed by a successful retry.
The stopped-session check reads the model and options through
`GetWorkspaceInfoForSession`. It stops at the launch input boundary.

All 29 selected model and orchestrator tests passed three shuffled
runs. Separate mock ACP tests passed for model-scoped option replay
and explicit provider recovery. The latter retains its own model.
The original offline fixture kept the session waiting for input. A user
stop sets it to cancelled, which the live settings lookup used to skip.
The new regression checks a cancelled session even while its retiring
process reports readiness. Save the edit and Undo for the next launch
without contacting or restarting that process.

Desktop and mobile Chromium ran `task-thread/live-stage-settings.spec.ts`
against the mock ACP process. A separate task changed a workflow stage.
The idle agent reported the new model on its next prompt and the previous
manual choice after Undo. A stopped session stayed cancelled during both
writes. On explicit relaunch the same session reported the manual choice.
A running turn remained blocked while the editor showed Applying. After
release, the first queued prompt reported the new model. Undo restored
the previous selection for the following prompt. The frontend shows
Applied after acknowledgement and drops that label on Undo. Store the
acknowledgement on the journal row so reloading or reconnecting can
recover it even if a client saw only the earlier failure. Leave legacy
rows unconfirmed. An older failure cannot override a recorded success.

### GitLab watch settings

The Assistant can include repository and branch selection in the same
confirmation as a limit or prompt change. An omitted limit preserves the
cap. Explicit null clears it through GitLab's zero-valued update. A
branch needs a repository. Reject an invalid binding before saving any
part of a patch.

SQLite and isolated PostgreSQL 16.16 passed two shuffled runs covering
all 14 writable fields per watch, qualified keys, clearing the cap,
defaulting the branch, unbinding and rejecting a foreign repository.
Dispatcher tests exercised seven watch types on the configuration,
Kanban task and office task surfaces. All 21 combinations rejected
permission denial, a foreign workspace and a stale preview. Confirming
after a poll delivered the exact requested changes once. The generated
contract check, scoped Go lint and 81 web tests passed.

### Integration settings readback and ownership

Extended the GitLab adapter tests to all seven watch types. A missing
GitHub or GitLab watch can arrive as a typed nil. Validate the ID and
workspace before reading, previewing or writing. Jira, Linear and
Sentry now reject the entire patch when a nonempty branch has no
repository, matching GitLab.

Two shuffled runs on SQLite and isolated PostgreSQL 16.16 covered
84 watch fields, foreign workspaces, missing targets, and the six
GitHub workspace settings. Undo restored both presets after a separate
scope and credentials edit, and a second inverse failed the conflict
check. Dispatcher confirmation and adapter persistence are separate
tests. These checks did not contact a remote provider.

### Managed settings parity

Storage confirmations include the existing temporary artifact policy
and the switch allowing Go cache cleanup during active work. Show the
storage page's build disruption and permanent deletion warning when
enabling that switch. Both settings share the normal admin check,
confirmation and reviewed document digest.

SQLite and isolated PostgreSQL 16.16 covered 18 storage fields, one
runtime override and 17 utility, editor and notification fields. Tests
compare qualified mixed patches with settings reads, check stale
approvals and verify webhook configuration privately and redaction in
public results. Utility tests exercised stored profile selection without
a live resolver. No builds, notifications or cleanup runs were triggered
by those settings. Both shuffled runs of 95 selected Go tests and 98 web
tests passed, along with scoped lint, locale checks, the catalog check
and the fast type check using the installed static tsrs binary.

### Parent task stop and notification routing

The integration test sends the stop through the scoped parent session.
It checks that the child remains active until confirmation, then blocks
runtime shutdown to verify that logical cancellation completes first.
A repeat request reports that the task is no longer running. The gateway
test checks each change and hold subscription directly, including failed
application. Lifecycle and transcript ordering each use one wildcard.

### Integrated browser pass

The stage test waits for the receipt to return after each page reload
before checking its pending or applied status. All 28 desktop and mobile
Chromium cases passed together across live stage settings, goal creation,
workflow edits, plugin approval and independent settings Undo. The run
used the mock agent and local plugin fixture.

### Operational checks

Count journal outcomes and hold transitions. Measure the first confirmation
claim and successful application acknowledgement. Replaying a confirmation
or repeating an acknowledgement must not add another observation. The
controller and dispatcher tests exercise these transitions and stale Undo.
