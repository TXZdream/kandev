---
status: draft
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

## Out of scope

Shared workspaces, automatic scheduling, sandbox providers, arbitrary port
forwarding, new web views and automatic deletion of working files.
