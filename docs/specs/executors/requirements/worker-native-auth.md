---
status: draft
system: executors
created: 2026-12-18
owners:
  - kandev
---

# Worker native authentication requirements

## Overview

A private worker owner can sign an agent into a subscription on the execution
device once and use it across tasks. Executors owns the binding of agent access
to an enrolled machine, sandbox and execution profile. This extends
[registered workers](registered-worker.md) and [remote credentials](remote-agent-credentials.md).

## Terminology

Native sign-in uses the selected worker's own provider login. Managed sign-in
delivers selected files or configured secrets from Kandev. A login attempt
is a time-limited interaction independent of a task.

## Requirements

### REQ-EXECUTORS-WORKER-AUTH-001: Explicit authentication choice

**Intent:** Make the credential source predictable before launching a task.

#### Acceptance criteria

- **AC-EXECUTORS-WORKER-AUTH-001.1:** The managed worker profile shall offer native authentication alongside managed file and API key methods. Show the device, profile-wide impact and trusted task access before saving. Changing modes shall preserve previous managed selections without using them in native mode.
- **AC-EXECUTORS-WORKER-AUTH-001.2:** Existing profiles shall retain current behavior until explicitly changed. Old devices shall offer upgrade guidance. External relays, other providers, Git and GitLab authentication shall retain their behavior.
- **AC-EXECUTORS-WORKER-AUTH-001.3:** Native launch shall suppress managed agent credential delivery and incompatible proxy bindings. Missing readiness shall block launch with a path to sign in, preserving the task draft. No fallback to a different account, agent or machine.

### REQ-EXECUTORS-WORKER-AUTH-002: Device sign-in lifecycle

**Intent:** Complete native login and observe the actual worker runtime.

#### Acceptance criteria

- **AC-EXECUTORS-WORKER-AUTH-002.1:** Only the authenticated administrator who owns the private workspace and profile shall inspect or change sign-in. For Antigravity, Codex, Claude Code and Gemini CLI, show runtime-specific readiness, missing tools, unsupported versions, offline, busy and revoked states. Never infer login from installation.
- **AC-EXECUTORS-WORKER-AUTH-002.2:** Support sign-in, cancellation, expiry, retry, reauthentication and confirmed sign-out. Present provider-required browser or terminal steps at the correct device. A fresh probe shall verify success. Duplicate commands and late replies shall have no effect on another attempt.
- **AC-EXECUTORS-WORKER-AUTH-002.3:** Desktop and phone shall expose the same operations with localized labels, keyboard navigation, announced progress and recovery after reload. Explain when authorization must finish on the worker.

### REQ-EXECUTORS-WORKER-AUTH-003: Local persistence and isolation

**Intent:** Keep native sessions usable across tasks without sharing personal accounts.

#### Acceptance criteria

- **AC-EXECUTORS-WORKER-AUTH-003.1:** A second task and a restarted worker shall reuse the same verified login. Preserve the original runtime and account binding during recovery. Other runtimes, devices, owners and workspaces shall have no access.
- **AC-EXECUTORS-WORKER-AUTH-003.2:** Provider tokens, cookies, personal home contents, authorization codes returned by the provider and raw terminal output shall stay off the controller and its logs. No implicit import of a personal login.
- **AC-EXECUTORS-WORKER-AUTH-003.3:** Logout shall invalidate local reuse without deleting working files. Reject conflicting operations during use. Revocation or permission loss shall block further access immediately. An unreachable device shall never report confirmed cleanup.

## Out of scope

Public OAuth callbacks, automatic CLI installation, shared workspaces, automatic
personal-home discovery and changes to provider subscription entitlements.

## Related design

[Worker native authentication](../system-design/worker-native-auth.md)
