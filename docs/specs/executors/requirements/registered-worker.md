---
status: active
system: executors
created: 2026-12-17
owners:
  - kandev
---

# Registered worker requirements

## Overview

A developer selects a local machine for a cloud-managed task without opening
an inbound port on that machine. Executors own placement, admission and recovery.

## Terminology

A worker is an enrolled machine identity. An allocation is one session's
runtime on that machine. A relay connects the cloud to the outbound worker.

## Requirements

### REQ-EXECUTORS-WORKER-001: Device enrollment

**Intent:** Let an operator pair and withdraw a machine for one trusted workspace.

#### Acceptance criteria

- **AC-EXECUTORS-WORKER-001.1:** An operator can issue a one-use invitation and pair a worker over outbound TLS. Concurrent redemption succeeds once. Expired or reused invitations fail.
- **AC-EXECUTORS-WORKER-001.2:** The operator can list stable IDs, names, last contact and online, busy, offline or revoked status across service restarts. Credentials stay out of listings, logs and command arguments.
- **AC-EXECUTORS-WORKER-001.3:** Revocation closes live access and denies reconnects. A different installation or workspace cannot allocate or access the worker even with its ID.

### REQ-EXECUTORS-WORKER-002: Explicit local placement

**Intent:** Use a chosen machine through the existing executor profile picker.

#### Acceptance criteria

- **AC-EXECUTORS-WORKER-002.1:** A selected online worker runs a task in a fresh session directory with Git, file operations, terminal and agent streaming. The cloud runs no task shell, checkout or agent.
- **AC-EXECUTORS-WORKER-002.2:** Concurrent starts admit at most one allocation. Offline, busy, incompatible, disabled and unauthorized targets fail without fallback or unrelated process access.
- **AC-EXECUTORS-WORKER-002.3:** Only authenticated traffic for the active allocation reaches its control and session services. Expired grants, other ports and superseded connections fail.

### REQ-EXECUTORS-WORKER-003: Recovery and cleanup

**Intent:** Preserve the identity and edits of an interrupted task.

#### Acceptance criteria

- **AC-EXECUTORS-WORKER-003.1:** After network loss or a service restart, a surviving allocation reconnects to the same runtime and edits. A lost launch response or stale retry cannot start a second agent.
- **AC-EXECUTORS-WORKER-003.2:** Unreachable or unverifiable resources remain unresolved. An expired runtime cannot be presented as resumed. An offline worker stops its managed processes after the documented grace period and preserves files.
- **AC-EXECUTORS-WORKER-003.3:** Authorized cleanup stops only the recorded allocation. Duplicate cleanup is safe, uncertain cleanup stays pending and late cleanup cannot stop a successor.

### REQ-EXECUTORS-WORKER-004: Built-in administration

**Intent:** Let an administrator manage machines inside Kandev from a fresh installation.

#### Acceptance criteria

- **AC-EXECUTORS-WORKER-004.1:** On a supported self-hosted installation, Settings shows Workers without a package upload, a second domain, a separate service or a pasted credential. A fresh installation starts no task or local worker. Missing prerequisites explain the remedy without breaking other executors.
- **AC-EXECUTORS-WORKER-004.2:** Only authenticated instance administrators authorized for the selected private workspace can list devices, retrieve pairing status, issue or cancel invites, approve pairing or revoke devices. A removed permission takes effect before mutation. Other users see only their authorized task choices.
- **AC-EXECUTORS-WORKER-004.3:** Upgrading preserves installed provider identity, workspaces, task bindings, disabled state, existing external relay settings and GitLab connections. Externally managed devices keep working and show their management location. No automatic takeover or cross-mode fallback occurs.

### REQ-EXECUTORS-WORKER-005: Guided installation

**Intent:** Let an operator connect a machine without knowing an internal identifier.

#### Acceptance criteria

- **AC-EXECUTORS-WORKER-005.1:** From an empty list or Add worker, select a private workspace and Linux or WSL2, review requirements, network exposure and startup behavior, and copy one verified installation command. Help is available before issuing an invitation. No reusable credential or bearer invitation appears in that command.
- **AC-EXECUTORS-WORKER-005.2:** The target checks prerequisites and package integrity before installing. The operator compares the target fingerprint and approves the intended machine. A pending, expired, cancelled, conflicting or mismatched attempt cannot execute work. Show recovery steps for each failure without overwriting an existing identity.
- **AC-EXECUTORS-WORKER-005.3:** Successful pairing creates one usable private profile named after the device. Duplicate delivery, reload, restart and retry after a failed save never duplicate a profile. A saved but offline machine shows why it cannot start. New Task uses the existing selector without manual ID entry.

### REQ-EXECUTORS-WORKER-006: Device operation and clarity

**Intent:** Make availability, authority and local data retention understandable before dispatch.

#### Acceptance criteria

- **AC-EXECUTORS-WORKER-006.1:** Device details show workspace, owner and permitted use, connection and allocation state, last contact, worker version, compatible agent tools, local file retention and GitLab setup status. Distinguish missing, stale and unsupported information. Link to existing settings without transferring secrets or changing permissions.
- **AC-EXECUTORS-WORKER-006.2:** An administrator can rename the display profile and revoke a selected device after reviewing active work and local file consequences. Busy, revoked and unresolved devices cannot start new work. Pending cleanup stays visible until verified. Renaming or reconnecting cannot retarget prior work.
- **AC-EXECUTORS-WORKER-006.3:** Desktop and phone support installation, retry, selection and management with localized copy and keyboard access. The primary path never asks for a Worker ID or relay credential. No error is shown for an untouched required name. No unknown retention placeholder replaces known local behavior.

## Out of scope

Shared workspaces, automatic scheduling, sandbox providers, arbitrary port
forwarding, native Windows execution and automatic deletion of working files.
