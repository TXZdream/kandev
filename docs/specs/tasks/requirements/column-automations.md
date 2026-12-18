---
status: active
system: tasks
created: 2026-12-17
owners:
  - kandev
---

# Workflow column automations

## Overview

A release coordinator moving four cards into integration needs to see how to start one release task. Workflow steps own that next action. Office automations own execution, credentials and run history.

## Terminology

- **Column action** links a step to an existing automation with a short button label.
- **Entry** means a committed move into a different step. Creation, sorting and a pending move do not count.
- **Output task** means the task the automation launches. Its progress can outlast the trigger.

## Requirements

### REQ-TASKS-COLUMN-AUTOMATIONS-001: Make the next action discoverable

**Intent:** Keep the action beside the work, including after refresh.

**User story:** As a workflow editor, I want to offer the right automation at each stage without relying on column names.

#### Acceptance criteria

- **AC-TASKS-COLUMN-AUTOMATIONS-001.1:** An authorized editor can link, rename, change mode and unlink an eligible automation at its destination step. Manual is the default. Existing destinations alone expose no action. Unlinking preserves automation history and other triggers.
- **AC-TASKS-COLUMN-AUTOMATIONS-001.2:** Desktop shows the action under the step name. Phone shows it under the selected step tabs. After a successful manual-mode move, give the mover a localized next-step hint with the action. Cancelled or rejected moves, reordering and observers receive no hint. The action survives dismissal and reload.
- **AC-TASKS-COLUMN-AUTOMATIONS-001.3:** A disabled or unavailable target cannot run. Users without access learn no private names or task details. Keyboard and touch users can reach actions without initiating drag or swipe.
- **AC-TASKS-COLUMN-AUTOMATIONS-001.4:** Every saved editable step offers Link existing automation even when no candidates qualify. Unsaved steps explain how to save first. Read-only viewers cannot mutate links. Distinguish loading, retryable failure, no visible automations and no eligible choices.
- **AC-TASKS-COLUMN-AUTOMATIONS-001.5:** List each automation visible to the editor in this workspace once, including existing links and incompatible choices. Show applicable reasons inline, including the actual destination when readable and what must change. Never reveal inaccessible names or credential details. Reasons remain readable by keyboard, screen reader and touch without hover.
- **AC-TASKS-COLUMN-AUTOMATIONS-001.6:** Only eligible unlinked entries can be selected. Selection previews the action without writing. Confirm links once with the existing label and mode rules. Cancel, failed checks and stale selections cannot silently create, retarget, enable or run an automation. Existing links remain editable and removable. Desktop and phone preserve the same outcomes after reload.
- **AC-TASKS-COLUMN-AUTOMATIONS-001.7:** In attended conversations with configuration tools, authorized editors can request an existing manual link. Preview the automation, workflow, step and label. Only explicit confirmation may persist it. Reject incompatible, cross-workspace, stale and duplicate requests. Cancellation preserves the original configuration. Never launch work, enable the automation, expose prompts or switch to automatic entry.

### REQ-TASKS-COLUMN-AUTOMATIONS-002: Start one independent task per fresh confirmation

**Intent:** Separate staging cards, launching work and authorizing deployment.

**User story:** As a coordinator, I want to start a second task while the first continues and avoid accidental duplicate launches.

#### Acceptance criteria

- **AC-TASKS-COLUMN-AUTOMATIONS-002.1:** Moving four cards into a manual step starts zero runs. One confirmed action starts one automation with its existing inputs. Show the step, automation and scope before starting. Cancel starts nothing. Integration and production are separate actions. Neither grants later approval.
- **AC-TASKS-COLUMN-AUTOMATIONS-002.2:** Repeated submissions, concurrent clients and reconnects using the same displayed binding revision yield at most one launch across all clients. Show the existing operation or a pending check. Distinguish rejection, skip, failure and uncertain delivery. Never retry an uncertain launch automatically.
- **AC-TASKS-COLUMN-AUTOMATIONS-002.3:** Each configured manual action keeps one primary play button with its saved label or automation name, including while submitting, waiting, running, after failure, after completion and after reload. No task title, progress text, history row or status badge appears in the column header. Existing task cards retain status and navigation. The rule applies on desktop and phone, including empty visible columns.
- **AC-TASKS-COLUMN-AUTOMATIONS-002.4:** On desktop and phone, the button and move hint check the current binding and offer the normal confirmation even during an earlier launch, active session or wait for input. A failed check offers retry without launching. Recheck at submission and reject stale or revoked confirmations.
- **AC-TASKS-COLUMN-AUTOMATIONS-002.5:** Each fresh confirmed manual new-task column action can create an independent task even at or above the saved concurrent run limit. Preserve earlier tasks and runs, including open decisions and review cards waiting for input. A new launch neither approves a release nor proves earlier success. Preserve the configured limit and its enforcement for automatic entry and all other launch paths.

### REQ-TASKS-COLUMN-AUTOMATIONS-003: Opt into automatic entry

**Intent:** Let repeatable workflows run per incoming card while shared release steps remain manual.

**User story:** As an editor, I want to know precisely how many executions a move can cause.

#### Acceptance criteria

- **AC-TASKS-COLUMN-AUTOMATIONS-003.1:** Explicit opt-in explains one attempt per eligible card, including bulk moves. The column displays automatic mode and history. A later exit and re-entry is a new opportunity. Enabling never processes cards already present.
- **AC-TASKS-COLUMN-AUTOMATIONS-003.2:** Replay of one entry, output task creation, automation-generated moves, rejected moves and stale or revoked bindings produce no additional launch. A failed or skipped attempt leaves the card in place and exposes the outcome to authorized users.

## Out of scope

- Inferring release policy from localized labels, selecting a branch, sending visible cards as a release manifest, advancing cards after deployment or changing agent consent handling.
- Migrating live workspaces or enabling any existing automation without configuration.
