---
created: 2026-12-18
status: in_progress
requirements:
  - REQ-EXECUTORS-WORKER-AUTH-001
  - REQ-EXECUTORS-WORKER-AUTH-002
  - REQ-EXECUTORS-WORKER-AUTH-003
system_design:
  - ../../specs/executors/system-design/worker-native-auth.md
legacy_specs: []
---

# Implementation plan for worker native authentication

## Overview

Start with a device sign-in independent of any task. Prove isolation and
reuse at launch before exposing the controls. See the [requirements](../../specs/executors/requirements/worker-native-auth.md),
[system design](../../specs/executors/system-design/worker-native-auth.md) and [decision](../../decisions/2026-12-18-worker-native-auth.md).

## Scope

Managed Linux amd64 workers including WSL2. Preserve external relay profiles,
managed credentials and the host login surface. No automatic account import,
inbound worker listener or cloud OAuth exchange.

## Technical approach

Extend workeradmin and the existing signed WSS connection. Bind native state
to a single runtime on one device, reuse profile auth_mode and the executor
credential suppression path. Use the existing profile config map. Persist
attempt-independent generation evidence with worker operations. Require an
explicit protocol capability before activation and ship matching provider and
daemon packages. Provide an identity-preserving upgrade from 0.3.0. Verify
the old pinned installation and new artifact before replacing the binary.
Keep the paired device key and provider installation ID. Reconnect, probe
and roll back on failed readiness. Never overwrite external credentials.

| Runtime | Worker login | Evidence | Unsupported behavior |
| --- | --- | --- | --- |
| Antigravity CLI | agy acp --login | Fresh ACP subscription probe | Explain missing CLI or local callback |
| Antigravity standalone | Native ACP personal OAuth where advertised | Probe same binary and identity | Keep CLI and standalone distinct |
| Codex | codex login --device-auth | Device grant and matching runtime probe | Show required CLI upgrade |
| Claude Code | claude auth login | CLI login and bridge probe | Explain missing bridge or keyring |
| Gemini CLI | gemini interactive login | Local continuation and fresh probe | Direct user to worker terminal |
| Older or external worker | Existing managed path | Upgrade and regression fixtures | No new native action |

## ASCII UI preview

### UI-01: Settings > Workers > Executor profile

```text
Desktop                                      Phone
Office Linux / Agent authentication          < Office Linux
(o) Native on worker  ( ) Managed            Authentication [Native v]
All agents in this profile                   Trusted tasks use this account
Trusted tasks use this account               Antigravity   [Sign in]
Antigravity   Signed out  [Sign in]          Codex         [Manage]
Codex         Ready       [Manage]           [Save]
[Save]                                       +--------------------------+
                                             | Antigravity / Signing in |
Managed                                      | Finish on Office Linux   |
[ ] Copy authentication files                | [Check again] [Cancel]   |
[ ] API key [Select secret]                  +--------------------------+
```

### UI-02: Native sign-in and recovery

```text
Checking...                 Offline                 [Retry]
Waiting for consent         Finish on Office Linux  [Cancel]
Device authorization        [Open provider]         [Cancel]
Ready                       [Sign in again]         [Sign out]
Expired                     [Retry]
Busy / Revoked / Upgrade required                   [Details]
```

Keep the source above agent actions. Save a mode change before login.
Show confirmation before logout. Use a compact desktop dialog and a phone
bottom drawer with fixed title and actions, scrolling content, 44 px touch
targets and keyboard focus return. Status changes use a live region. Keep
labels localized. Spacing and sample names are illustrative. Both views cover
AC-EXECUTORS-WORKER-AUTH-001.1 and AC-EXECUTORS-WORKER-AUTH-002.1 through .3 in the desktop and mobile browser checks.

## Tests

Run commands in the linked work orders from the repository root. These are
planned tests. Use synthetic accounts and deterministic provider fixtures.

- AC-EXECUTORS-WORKER-AUTH-002.1 and .2 and AC-EXECUTORS-WORKER-AUTH-003.2 and .3 map to apps/backend/internal/workeradmin/native_auth_test.go TestWorkerNativeAuthScope and plugins/worker/tests/e2e/native_auth_test.go TestNativeAuthLifecycle. Include overlapping actions, disconnect, late success, cancellation, revocation and redaction.
- AC-EXECUTORS-WORKER-AUTH-001.1 through .3 and AC-EXECUTORS-WORKER-AUTH-003.1 through .3 map to apps/backend/internal/task/service/managed_worker_test.go TestNativeAuthMode and the existing TestRegisteredWorker in plugins/worker/tests/e2e/worker_test.go. Extend the managed subtest for separate tasks, restart, binding changes, busy logout and stale recovery. Check the original managed path too.
- AC-EXECUTORS-WORKER-AUTH-002.3 and AC-EXECUTORS-WORKER-AUTH-001.1 map to apps/web/components/settings/worker-native-auth.test.tsx and plugin-executor-credentials.test.ts. Cover the save baseline and stale status.

## E2E tests

UI-01 and UI-02 run in apps/web/e2e/tests/auth/worker-native-auth.spec.ts
(auth) and mobile-worker-native-auth.spec.ts (mobile-chrome). Cover all
criteria of REQ-EXECUTORS-WORKER-AUTH-001 and REQ-EXECUTORS-WORKER-AUTH-002 plus
AC-EXECUTORS-WORKER-AUTH-003.3. Use an authenticated server and a disposable worker.
Run at least one complete authorization-to-task flow without mocking the
management API. Record separate Linux and WSL2 checks for local callbacks.

## Work orders

- [ ] [Worker sign-in and local identity](task-01-login.md)
- [ ] [Bind native identity to task execution](task-02-launch.md)
- [ ] [Native sign-in controls and task recovery](task-03-settings.md)

## Verification results

Pending implementation.

## Risks

CLI callbacks, terminal prompts and credential layouts vary by version.
Verify each supported variant before advertising it. A task granted access
to a login can use its authority. Keep the private workspace restriction.
