---
created: 2026-12-10
status: done
requirements:
  - REQ-TASKS-COMMAND-CENTER-001
  - REQ-TASKS-COMMAND-CENTER-002
  - REQ-TASKS-COMMAND-CENTER-003
  - REQ-TASKS-COMMAND-CENTER-004
  - REQ-TASKS-COMMAND-CENTER-005
system_design:
  - ../../specs/tasks/system-design/ai-native-command-center.md
legacy_specs: []
---

# Implementation Plan: AI-Native Command Center

## Overview

Move Kandev from a form-first, IDE-shaped workbench to an inbox-first product
driven by one assistant. Decisions fixed by the user on 2026-12-10:

- Primary user directs AI work and does not read code in Kandev.
- Home is the **Today Inbox** (`Needs you` / `Done` / `Running` + composer).
- The assistant has the user's full capability everywhere. Reversible changes
  apply immediately with **undo**; only irreversible actions are **held** for
  confirmation.
- A task is **one conversation thread** with its outcome at the top.
- One **System Setup** page remains for installation-level configuration.
- The visual world is chosen in an Impeccable direction round (work order 03),
  not pinned in the specification.

## Scope

### In scope

- Capability parity, change journal, undo, irreversible holds, live
  application of changes (REQ-001).
- Today Inbox and goal-to-task resolution (REQ-002).
- Task Thread and removal of every embedded IDE surface (REQ-003).
- In-place configuration overlays and System Setup consolidation (REQ-004).
- Replacement visual system and phone parity (REQ-005).

### Out of scope

See the requirement document's exclusions.

## Dependency order

| Order | Wave | Depends on | File | Result |
| --- | --- | --- | --- | --- |
| 01 | 1 | none | [task-01-assistant-parity-and-change-journal.md](task-01-assistant-parity-and-change-journal.md) | Every entry point has configuration tools; reversible changes journaled with undo; receipts render in existing chat |
| 03 | 1 | none | [task-03-visual-world-and-shell.md](task-03-visual-world-and-shell.md) | Direction round run, tokens replaced, slim rail, single assistant host |
| 02 | 2 | 01 | [task-02-irreversible-holds-and-live-apply.md](task-02-irreversible-holds-and-live-apply.md) | Effect classes on tools, confirmation cards, live stage settings and recovery restart |
| 05 | 2 | 03 | [task-05-task-thread-and-workbench-removal.md](task-05-task-thread-and-workbench-removal.md) | Task Thread replaces Dockview; IDE surfaces deleted |
| 04 | 3 | 01, 02, 03 | [task-04-today-inbox.md](task-04-today-inbox.md) | Today Inbox at `/`, board at `/board`, goal-to-task, assistant panel |
| 06 | 3 | 01, 03 | [task-06-in-place-config-and-system-setup.md](task-06-in-place-config-and-system-setup.md) | Overlays on objects, `/system-setup`, preserved settings links |

Order rationale: capability and safety (01, 02) land before any surface depends
on them; the visual world (03) lands before new surfaces are built so nothing is
styled twice; the Task Thread (05) only needs the shell; the inbox (04) needs
holds to show in `Needs you`.

## ASCII UI preview

Structural choices (region order, what is pinned, where the composer sits,
scroll owners, what is absent) are requirements. Copy, counts, and spacing are
illustrative and must be localized. Colors are decided in work order 03.

### UI-01: Today Inbox, desktop (`/`, 2 items need the user, assistant panel closed)

```text
+-----------+----------------------------------------------------------+
| Acme   v  |  Today                                    [History] [...]|
|           +----------------------------------------------------------+
| > Today 2 |  NEEDS YOU  2                                            |  <- scroll owner
|   Board   |  ! Login flow    Support Apple sign-in too?  [Yes] [No]  |
|           |  ! Billing CSV   PR #412 ready, checks pass  [Merge...]  |
| ACTIVE    |                                                          |
| o Login   |  DONE TODAY  3                                           |
| o Billing |  v Mobile nav    Menu collapses under 768px. PR #409     |
| o Search  |  v Rate limits   429s now retry with backoff. PR #405    |
|           |  v Docs typo     Fixed README install step. PR #404      |
|           |                                                          |
|           |  RUNNING  4                                              |
|           |  ~ Search        Writing tests (stage: Build)            |
|           |  ~ ...                                                   |
|           +----------------------------------------------------------+
| Setup     |  [ Tell the AI what to build or change...          (^) ] |  <- fixed
+-----------+----------------------------------------------------------+
```

- `[Merge...]` is an Irreversible Action: activating it shows a Confirmation
  Card inline in the row.
- No forms, no "new task" dialog. The composer is the only way to start work.

### UI-01E: Today Inbox, empty workspace

```text
|  Nothing yet. Start with one of these, or type your own:     |
|  [ Add a health-check endpoint to acme-api ]                 |
|  [ Fix the flaky login test in acme-web ]                    |
|  [ Write a README section for local setup ]                  |
|  [ Tell the AI what to build or change...              (^) ] |
```

### UI-02: Today Inbox with assistant panel open, desktop

```text
+-----------+--------------------------------+-------------------------+
| rail      |  Today (inbox, still usable)   |  Assistant          [x] |
|           |  NEEDS YOU 2 ...               |  You: Add a QA review   |
|           |  DONE TODAY 3 ...              |  stage before Done.     |
|           |                                |                         |
|           |                                |  AI: Done.              |
|           |                                |  +-------------------+  |
|           |                                |  | CHANGED workflow  |  |
|           |                                |  | Build > Review >  |  |
|           |                                |  | +QA review > Done |  |
|           |                                |  | This workspace    |  |
|           |                                |  | Applied   [Undo]  |  |
|           |                                |  +-------------------+  |
|           |                                |  [ Message...     (^) ] |
+-----------+--------------------------------+-------------------------+
```

- The panel belongs to the shell and stays open across Today, Board, and Task.

### UI-02M: Phone, Today Inbox and assistant sheet

```text
+---------------------------+      +---------------------------+
| Acme v           [...]    |      | <  Assistant              |
+---------------------------+      +---------------------------+
| NEEDS YOU 2               |      | You: Add a QA review...   |
| ! Login flow              |      | AI: Done.                 |
|   Apple sign-in too?      |      | [CHANGED workflow ...     |
|   [Yes]  [No]             |      |  This workspace  [Undo]]  |
| ! Billing CSV  [Merge...] |      |                           |
| DONE TODAY 3              |      |                           |
| v Mobile nav  PR #409     |      |                           |
| RUNNING 4 ...             |      |                           |
+---------------------------+      +---------------------------+
| [ Tell the AI...     (^) ]|      | [ Message...         (^) ]|
+---------------------------+      +---------------------------+
  list scrolls; composer fixed       full-height sheet; back returns
  above safe area                    to inbox at same scroll
```

### UI-03: Task Thread, desktop (`/t/:id`, one open decision)

```text
+-----------+----------------------------------------------------------+
| rail      | < Today   Login flow                 [Stage: Build v]     |
|           | NEEDS YOU  Built email + Google login. Waiting on one     |
|           |            question.          PR #418 ^  (opens GitHub)   |
|           +----------------------------------------------------------+
|           | ! Support Apple sign-in too?   [Yes] [No] [Reply...]      |  <- pinned
|           +----------------------------------------------------------+
|           |  You: Build login with email and Google.                 |  <- scroll owner
|           |  AI: On it.                                              |
|           |  > 14 steps (edited 6 files, ran tests)       [expand]   |
|           |  +----------------------------------------------------+  |
|           |  | CHECKS  12 passed, 0 failed                        |  |
|           |  +----------------------------------------------------+  |
|           |  +----------------------------------------------------+  |
|           |  | PREVIEW  login-flow.preview.acme.dev  ^            |  |
|           |  +----------------------------------------------------+  |
|           |  AI: Should Apple sign-in be included?                   |
|           +----------------------------------------------------------+
|           |  [ Message the agent...                            (^) ] |
+-----------+----------------------------------------------------------+
```

- Absent by requirement: editors, file tree, terminal, diff panes, panel
  tabs, layout presets.
- Phone: same column; header collapses to back, title, outcome state, PR icon;
  pinned decision stays above the thread; composer fixed above safe area.

### UI-04: Receipt and hold states (inline in any conversation)

```text
Reversible, applied              Undo blocked                   Irreversible, held
+--------------------------+     +--------------------------+   +---------------------------+
| CHANGED default model    |     | CHANGED default model    |   | CONFIRM  Merge PR #412    |
| Sonnet -> Opus           |     | Sonnet -> Opus           |   | Billing CSV into main.    |
| This workspace           |     | Can't undo: changed again|   | Can't be undone here.     |
| Applied        [Undo]    |     | by you at 14:02. [View]  |   | [Cancel]       [Confirm]  |
+--------------------------+     +--------------------------+   +---------------------------+
```

- `Applying` precedes `Applied` until running sessions pick the change up.

### UI-05: In-place overlay, desktop sheet / phone drawer

```text
Board column header [Build v] -> sheet over the board (board stays mounted)
+-------------------------------+
| Workflow: Delivery        [x] |
| 1 Plan                        |
| 2 Build      instructions >   |
| 3 QA review  (new)            |
| 4 Done                        |
| [+ Add stage]                 |
| ----------------------------- |
| Scope: This workspace [Apply] |
+-------------------------------+
```

### UI-06: Rail and System Setup

```text
rail: Today (count) | Board | ACTIVE task list | ... | Setup (footer)
/system-setup: one page, sections: Agents & credentials | Connections | Executors | Updates & backups
        [x] returns to the exact prior route with composer text kept
```

## Tests

| Acceptance criteria | Unit / integration |
| --- | --- |
| 001.1-001.5, 001.7-001.8 | `apps/backend/internal/agent/mcpconfig/builtin_policy_test.go`; `apps/backend/internal/workflow/controller/change_journal_test.go`; handler authz parity tests in `apps/backend/internal/mcp/handlers/` |
| 001.6 | effect-class registration test in `apps/backend/internal/mcp/server/`; hold confirm/cancel idempotency tests |
| 002.2-002.5 | needs-you merge selector test; `create_task_from_goal` resolution tests (ambiguous repository) |
| 003.1, 003.4, 003.7 | outcome-state mapping test; tool-call folding test; route loader legacy-param test |
| 004.7 | settings redirect table test |
| 005.7 | i18n sweep (all locales, no em dashes) |

## E2E tests

| Flow | Criteria | Spec (project) |
| --- | --- | --- |
| From Home, ask to add a workflow stage; receipt appears; board shows it; undo removes it | 001.1, 001.3, 001.4, 002.8 | `goal-task.spec.ts` (chromium) |
| Same request from a task thread succeeds | 001.1 | `assistant-parity.spec.ts` |
| Task deletion is held and confirmed in Today | 001.6, 002.3 | `config-management.spec.ts` (chromium), `assistant_holds_test.go` (repeat confirmation) |
| Empty workspace starter prompt to created task card | 002.4, 002.6 | `today-inbox.spec.ts` and `goal-task.spec.ts` (chromium + mobile-chrome) |
| Inbox, assistant sheet, task thread on phone; 44px targets; no overflow | 002.7, 003.1, 005.5 | `mobile-today-inbox.spec.ts`, `mobile-task-thread.spec.ts` (mobile-chrome) |
| Task thread has no IDE DOM; legacy params open cleanly | 003.5, 003.7 | `task-thread.spec.ts` (chromium) |
| Overlay apply keeps route and draft; `/settings/...` link opens overlay | 004.1-004.3, 004.7 | `in-place-config.spec.ts` (chromium + mobile-chrome) |

## Integration review (2026-12-16)

All six work orders passed local acceptance. The [assistant permission
policy](../../decisions/2026-12-10-user-parity-assistant-tools.md) was
accepted on 2026-12-16. Fork CI was triggered for `656e5b2cc1`.

- **Local verification.** `make -C apps/backend test` passed across 402
  packages with tests. Backend lint, web type checks, lint and localization
  checks passed. The complete web suite passed all 3,089 files with 28,140
  passing tests. Four dormant Office approval submission tests were skipped.
  In one strict run, all 125 Chromium cases passed across
  desktop, authenticated and phone projects. Eight additional desktop and
  phone canvas cases passed. The browser tests use a mock agent and local
  providers. The settings inventory below records adapter coverage separately.

- **Receipts and confirmation (001.3–001.6).** The twenty-four inverse operations
  in `internal/workflow/models/change.go` cover step create, update and
  reorder, workflow settings, task fields, stage and workflow moves,
  task dependencies, repository comparison bases, repository set metadata,
  workspace settings, personal preferences, agent profile preferences,
  profile MCP enablement, agent MCP support, provider defaults, GitHub presets,
  utility agent and editor metadata, private notification provider names,
  plans, walkthroughs, handoff documents, agent review findings and canvas data. Confirmation covers
  cross-workspace task transfers, task archival, eight deletion actions, executor profile creation and updates, executor
  settings changes, mixed profile updates, MCP server replacement and
  attended plugin writes, agent MCP path changes and agent profile creation.
  Confirm stopping a child task or launching an additional session.
  Peer messages verify the sender. Explicit child interrupts require
  confirmation before claiming the send or queueing a message.
  Recheck the running sessions or resolved agent profile before acting.
  All six workspace catalog fields share one receipt and inverse.
  Comparison base changes support Undo. Adding sources and branch worktrees requires confirmation.
  Manual PR and MR link changes from conversations require confirmation.
  Shared prompt, automation and trigger writes require confirmation.
  PR and MR automation changes require confirmation across all three tools.
  Workflow creation and import require confirmation. Repository settings
  use conditional writes after confirmation. Remote URL validation alone
  does not write. Custom scripts, set membership and environments also
  require approval and a matching stored version. Issue and review watches
  check configuration independently of polling timestamps, then bind
  the write to the latest reviewed row. GitHub repository scope and task
  credential routing require confirmation for the entire patch. The settings and action tables below record the coverage.
  Live application covers workflow stage agent and model changes.
- **Visual coverage (005).** Desktop and phone checks covered deletion,
  clarification, permissions, review requests and failed tasks in both
  themes with reduced motion. The dedicated Inbox retains its separate
  count. The Today badge follows the active workspace across routes.
  Integrations stays collapsed until opened.
- **Delivery (003.6).** The local GitLab journey exercises worktree
  execution, runtime draft creation against the test provider, automatic
  association, completion, reopening from Today and external navigation.
  Independent pushes cover GitHub and GitLab discovery. No live provider
  publication was attempted.
- **Release evidence.** SQL guard and the race-enabled store conformance suite passed with
  SQLite and an isolated PostgreSQL 16.16 instance.

### Settings write coverage

Use the composed runtime registry and the checked discovery snapshot
for this audit. The default registry alone counted 316 writable fields
and missed six agent profile routing fields. The composed registry had
322. Retiring eight workbench preferences, adding four GitLab watch
binding fields, two storage policies, five automation fields and ordered
repository set members with branches brings the composed registry to
326 writable fields across 33 resource types as of 2026-12-16.

| Resources reconciled with the catalog | Fields | Evidence |
| --- | ---: | --- |
| Personal preferences | 73 | Scalar, workspace view and collection edits, reads and Undo in `preference_journal_test.go`. |
| Jira project, Linear team and Sentry instance name | 3 | `TestProviderDefaultJournal` covers scope, repeated edits, a private receipt, Undo and later conflicts on both databases. |
| Jira, Linear, Sentry, GitHub and GitLab watches | 84 | `TestIntegrationSettingsFields` compares each watch's complete writable patch with the stored row and settings readback on both databases. `TestWatchSettingsHold` checks the confirmation boundary separately. |
| GitHub workspace settings | 6 | `TestIntegrationSettingsFields` checks scope, task credentials and both preset fields, including Undo after unrelated edits. `TestGitHubSettingsHold` checks the mixed patch preview and rejects a stale confirmation. |
| Task, workflow, step and workspace settings | 29 | `TestCommandCenterSettingsUndo` writes all catalog fields through qualified keys, compares the settings readback, checks a single conversation receipt per patch and restores the original values. It rejects foreign workspace reads and writes with and without a workspace hint. |
| Utility agents, custom editors and notification providers | 17 | `TestManagedSettingsWrites` checks mixed updates and stale approvals, notification secrets in storage and redaction on read. Separate name edits exercise Undo. |
| Runtime overrides and storage maintenance | 19 | `TestManagedSettingsWrites` checks override set, reset and stale states. All 18 policy fields round-trip together. Docker changes need explicit acknowledgement. `TestManagedSettingsHold` exercises denial, preview and stale confirmation. |
| Automation definitions, triggers and shared prompts | 23 | `TestAutomationSettingsWrites` checks qualified updates, readback and stale writes on both databases. It checks trigger filters in storage, redacted reads and prompt sync ownership. `TestAutomationHoldPolicies` checks the private patch against the single confirmed call. |
| Repositories | 19 | `TestRepositorySettingsParityFields` saves 18 fields together in SQLite and checks qualified reads and secret references. `TestRepositoryRemoteURLGuardedMCP` covers remote URL changes separately, including preview and provider identity. |
| Repository sets, scripts and environments | 12 | `TestRepositorySettingsParity` checks ordered branches, legacy resets, script and environment edits and stale replay in SQLite and PostgreSQL. `TestExecutionSettingsHold` checks authority and rejects contradictory or invalid selections. |
| Executors and executor profiles | 13 | `TestExecutorSettingsParity` checks the six executor fields and seven profile fields on SQLite and PostgreSQL. It covers foreign access, sharing, retained operator settings, redacted values and concurrent saves. |
| Agent definitions, profiles and profile MCP | 28 | `TestProfileSettingsParity` exercises two agent settings, 24 profile fields and two MCP settings against the composed registry on SQLite and PostgreSQL. Cases cover dynamic routing revisions, provider credentials, plugin selection, clearing paths and mixed edits. |

All 326 writable fields have adapter or service evidence. This count
includes fields exercised in mixed patches and compatibility fields.
It does not establish end-to-end equivalence. Compare conversational
entry points, permissions, Undo and live effects independently.

The six routing fields cover execution grade, provider kind, base URL,
secret reference, MCP selection mode and selected servers. Both backend
handlers required confirmation for each mixed rename and routing patch.
The direct handler persisted all six qualified fields after approval.
The public compatibility tool accepts only name, model and auto-approval
edits. Use the generic settings tool for routing. Desktop and mobile
verified its MCP selection through the API after approval. The same
runtime manager resolved the new model and MCP selection after approval.
Admission resolved the new logical grade. A fresh local launch reached
the executor with the approved gateway and fixture credential. A missing
credential prevented executor creation.

The following compatibility fields remain readable. They are excluded
from assistant writes and have explicit recovery instructions.

- `agent_tab_close_behavior`, `changes_panel_layout`, `saved_layouts`
- `review_auto_mark_on_scroll`, `markdown_preview_by_default`
- `lsp_auto_start_languages`, `lsp_status_location`, `terminal_link_behavior`

Keep the CLI font settings, default editor, language installation and
server configuration paths, which still have consumers. Verify individual
fields, mixed patches, cross-workspace attempts and later edits before
sign-off. A receipt or hold for each resource alone is insufficient.

Review existing holds against the direct-apply decision too. For example,
separate a display name edit from a patch that also enables dispatch.
Repository sets now separate metadata edits from member replacements.
For an isolated reversible edit, require a receipt, a tested inverse and a conflict check. For changes with lasting
effects, show the effect before approval and keep the patch atomic.

### Action review

The 2026-12-16 registration inventory in `mcp/handlers/effect_class.go`
contains 44 reads, 38 actions labeled reversible, 30 irreversible actions,
four operator-only review commands
and seven handlers that classify settings, peer messages or plugin writes at runtime.
Several tools share a single inverse. A registration count cannot measure
how many actions a user can undo.

The following groups account for all 38 actions currently marked
reversible.

| Group | Actions | Acceptance evidence |
| --- | ---: | --- |
| Workflow and task edits | 10 | Verified task fields, edges, comparison bases, workflow settings, steps and moves at service or controller level. Pending launch prompts share a private, version-checked field receipt. Desktop and mobile verified a single receipt after a turn-end move. Undo checks the committed arrival, including a return to the same step. |
| Task creation | 3 | Keep the goal-to-task handoff immediate. Both creation routes and the one-shot owner-session title claim passed handler tests. Later renames use the field receipt. Goal resolution checks assistant identity and write access before returning choices. A stale repository selection requires a new answer. Desktop and phone verified a single session and the default agent response. Ordinary external-ID retries skip launch and repository association. |
| Content writes | 6 | Verified creation, replacement and conflict handling for plans, walkthroughs and handoff documents. Plan checks include exact edits, revision recovery, protected comments and Undo after reload. |
| Session activity | 3 | External follow-up and stop require trusted external transport, authenticated identity and session incarnation. Step completion requires the bound task, session, workspace and task write access. Downstream tests covered stale moves, review handoff, queue promotion and duplicate delivery. Legacy and engine step completion now track asynchronous entry through shutdown. Three runs of 88 orchestrator tests finished without access to a closed database. |
| Permission and clarification replies | 6 | Permission resolution requires external MCP or automation and checks the exact decision identity. SQLite and PostgreSQL verified single-use clarification claims. Parent replies target the asking session. SQLite and PostgreSQL serialize competing answers and guard rollback. Question and timeout requests require the calling session. Listing and answering operator questions requires trusted external MCP or a scoped automation. |
| Transfer audits and outcome reports | 3 | Transfer audits require trusted internal calls. The actual transfer now requires confirmation in attended conversations. Both outcome tools bind reports to the caller task and session. |
| Review publication | 1 | Undo restores displaced findings. Later review decisions block Undo. MCP callers cannot invoke the four operator controls. |
| Canvas data | 1 | 22 existing tests cover conditional state writes, tombstones, release authority and retained rollback candidates. SQLite and PostgreSQL verify private per-key Undo and atomic receipts. Creation and publication require confirmation before writing source files or publishing runnable code. |
| Coordinator proposals | 5 | All five require coordinator identity. Only eligible non-starting task creation supports automatic approval. Resume, message and move require manager approval and recheck the target. Approving an improvement stages a separate change. SQLite and PostgreSQL covered claim races, pause, limits and concurrent application. |

Today, Board and Task Thread passed the same mixed workflow update,
Undo and separate creation approval on desktop and mobile. The direct
and generic workflow tools distinguish viewers from owners on both MCP
surfaces. All three entry points also passed a plugin read and a
separately confirmed write on desktop and mobile. The plugin process
recorded the original conversation identity. The same six entry and device
combinations verified independent Undo for workspace defaults, task
titles and personal preferences. Both MCP surfaces rejected viewers for
eight settings resources. Task moves check permission before immediate or
queued execution. An authenticated owner and viewer verified separate attribution
and Undo permissions from shared history on desktop and mobile.
The dispatcher tests verify settings denials. Changes to a running
session stay pending until acknowledged. Undo now retires
outstanding acknowledgements and restores the model and options in the
launch input for stopped sessions. Desktop and mobile Chromium verified a
complete stop, edit, Undo and relaunch. The mock ACP agent reported the
original manual selection after resuming the same session. Both devices
also verified the pending receipt while a turn was running and the new
model on the first queued prompt after the turn ended. Reloads preserve
pending receipts and acknowledged results. Undo clears the stored
acknowledgement and rejects late application events.

### Shared sessions and runtime checks

All 14 authenticated desktop and phone cases passed across task launches,
immediate and queued follow-ups, Today, Board, Configuration and shared
history. The authenticated sender controls workflow access and personal
preferences. The executor owner remains unchanged. Two shuffled runs of
the journal and hold checks counted a repeated confirmation and a repeated
live acknowledgement only once. See [operational metrics](../../agent-observability.md).

## Risks

- **Task agents hold configuration tools.** Untrusted repository text can
  steer a reversible change. Mitigation is journaled undo, holds for
  irreversible actions, and a visible change history.
- **Undo coverage.** Only registered resource kinds are reversible. A
  mutating tool without a snapshot reader must be classed `irreversible`
  until one exists. The registration check alone does not prove coverage.
- **E2E churn.** Workbench specs are retired in work order 05; replacement
  coverage must land in the same PR.
- **Visual world risk.** Keep the implemented shell and `DESIGN.md` aligned.
