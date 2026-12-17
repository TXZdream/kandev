---
created: 2026-12-17
status: in_progress
requirements:
  - REQ-EXECUTORS-WORKER-001
  - REQ-EXECUTORS-WORKER-002
  - REQ-EXECUTORS-WORKER-003
  - REQ-EXECUTORS-WORKER-004
  - REQ-EXECUTORS-WORKER-005
  - REQ-EXECUTORS-WORKER-006
system_design:
  - ../../specs/executors/system-design/registered-worker.md
legacy_specs: []
---

# Implementation Plan: Built-in worker management

## Overview

Enable an administrator to connect a private Linux machine from Settings,
then select it by name for a task. Establish the managed endpoint before
enrollment, then expose ongoing operations after a profile can be recovered.
See the [requirements](../../specs/executors/requirements/registered-worker.md),
[design](../../specs/executors/system-design/registered-worker.md) and [decision](../../decisions/2026-12-17-managed-worker-relay.md).

## Scope

Include the self-hosted Linux amd64 distribution, outbound Linux and WSL2
workers, help, authenticated administration, private profile creation and
recovery. Exclude native Windows execution, multi-host relay clustering,
shared dispatch, sandbox providers, host resource monitoring and automated
GitLab credential enrollment. Planning does not start a worker or relay.

## Technical approach

Keep one provider and task admission path. Package a verified provider
archive and machine installer beside the runtime. Compose the existing
relay through a public adapter in the worker module. Add scoped host
management routes, durable mode and profile mappings, and native settings
views. Keep external and managed devices separate.

| Mode | Identity and transport | Expected evidence or failure |
| --- | --- | --- |
| Fresh host | Bundled worker v1, host HTTPS prefix | Explicit setup, verified download, authenticated WSS and lease test |
| Installed, unconfigured | Same approved installation ID | Offer adoption, preserve PAT, create no profile until approval |
| External | Existing pinned origin, credential and device ID | Standalone regression suite, CLI management retained |
| Disabled, unknown or unsupported | No automatic replacement | Repair guidance, no dispatch or fallback |
| Other executors | Current provider contracts | Existing picker and profile regression tests |

## ASCII UI preview

### UI-01: Settings > Workers, first visit

```text
Desktop                                     Phone
Settings / Workers         [Add worker]     < Workers
Workspace [Private v]                       [Private v]
No machines connected                       No machines connected
[Installation help]                         [Add worker]
HTTPS unavailable [Check again]              [Installation help]
External relay [View instructions]           [Check again]
```

Help stays available when setup is blocked. Show the external row only for external mode. AC-EXECUTORS-WORKER-004.1 through 004.3.

### UI-02: Add worker, installation and approval

```text
Desktop dialog                               Phone full screen
Add worker / 2 of 3                 [x]      < Install       2/3
Private > [Linux] [WSL2]                     [Linux] [WSL2]
Network access / requirements                Requirements [View]
[Verified command              ] [Copy]     [Copy command]
Waiting for connection... 09:59              Waiting... 09:59
Office Linux / fingerprint 91AE...           Office Linux
[Cancel]              [Confirm match]        91AE... [Compare]
Expired [New invitation]                     [Confirm match]
Profile failed [Retry save]                  [Cancel]
```

Show one step or failure at a time. Confirm only the selected candidate after comparison. Success shows Open device and New Task. AC-EXECUTORS-WORKER-005.1 through 005.3.

### UI-03: Workers, inventory and details

```text
Desktop list                Details            Phone card -> detail
[Private v] [Add worker]    Office [Rename]    < Office [More]
Office   Busy     Now       Owner / version    Busy / last seen
Laptop   Offline  3h        Agents / GitLab    Owner / agents
Lab      Revoked  1d        Local files        GitLab [Settings]
Stale [Refresh]             [Revoke]           Files [View]
[Loading...]                Cleanup pending    [Revoke]
```

Loading, stale and pending are alternate states. Confirm revocation in a dialog or phone sheet naming the device and impact. AC-EXECUTORS-WORKER-006.1 through 006.3.

### UI-04: Executors > Registered Worker and New Task

```text
Current new profile            Managed profile        Phone picker
Name [       ] Required        Office Linux           < Machine
Worker ID [             ]      Only me / Private      Office    Online
Retention unknown              Files kept locally     Laptop   Offline
[Create profile]               [Manage workers]        [Add worker]
                               Task [Office v]        [Use Office]
```

The current column represents the reported dialog. The managed path replaces it with linked profiles. Disabled rows explain the reason. AC-EXECUTORS-WORKER-002.2, 005.3 and 006.3.

Grouping and action order are required. Spacing and names are illustrative. Use existing UI tokens and all locales. Keep navigation and footer actions outside one scrolling body with safe-area padding. Use compact desktop controls, 44 px coarse targets, keyboard focus return and announced progress. Verify at 360 px without horizontal scrolling.

## Tests

In a fresh checkout run `(cd apps && pnpm install --frozen-lockfile)`.
Use an isolated, authenticated test instance, a trusted TLS fixture, a
dedicated non-root test account, Bubblewrap and a private workspace. Use
the existing worker and SDK tests as the starting point. The following
new test names are implementation targets. Each work order links exact commands.

| Criteria (AC-EXECUTORS-WORKER suffix) | Evidence |
| --- | --- |
| 004.1, 004.3, 002.3, 003.1 | apps/backend/internal/backendapp/managed_worker_test.go, TestManagedWorkerBootstrap and TestManagedWorkerRestart. Recreate services over persisted state. Confirm external identity, one owner and rejected stale leases. |
| 004.2, 001.2 | apps/backend/internal/backendapp/worker_admin_test.go, TestWorkerAdminScope. Direct requests, tenant switch, permission loss and inventory redaction. |
| 001.1, 005.1, 005.2 | plugins/worker/tests/e2e/worker_test.go, TestManagedPairing. Competing candidates, cancellation, lost delivery, tampered bytes and expired approval. |
| 005.3, 006.3 | apps/backend/internal/task/service/worker_profile_test.go, TestWorkerProfileReconcile and apps/web/components/settings/worker-management.test.tsx, pairing retry and private owner validation. |
| 001.3, 002.1, 002.2, 003.2, 003.3, 006.1, 006.2 | plugins/worker/tests/e2e/worker_test.go, extend TestRegisteredWorker for allocation, concurrent admission, restart, revocation, expiry, stale cleanup and preserved local edits. |

## E2E tests

Use apps/web/e2e/tests/settings with the existing test-base fixtures.
Each pair exercises chromium and mobile-chrome respectively. Verify keyboard
access, help, cancellation, reload and touch geometry with real user actions.

- UI-01 and the criteria beside the preview: worker-admin.spec.ts and mobile-worker-admin.spec.ts.
- UI-02 and the criteria beside the preview: worker-pairing.spec.ts and mobile-worker-pairing.spec.ts.
- UI-03 and UI-04 and the criteria beside the preview: worker-operations.spec.ts and mobile-worker-operations.spec.ts.

## Work orders

Execute in order. Each depends on the preceding outcome.

- [ ] [01 Ship a managed worker endpoint](task-01-host.md)
- [ ] [02 Expose worker administration and installation help](task-02-admin.md)
- [ ] [03 Install and pair a machine from the wizard](task-03-pair.md)
- [ ] [04 Manage connected machines and task selection](task-04-operations.md)

## Verification results

The host, pairing wizard and device operations are implemented. The work orders record checks and remaining live-device validation.
Run these package checks from the repository root.

```bash
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
git diff --check -- docs/plans/managed-workers docs/specs/executors docs/decisions
git status --short -- docs/plans/managed-workers
```

## Risks

Reverse proxies must support upgrades and the configured port. Test stale
authority after reconnect and revocation. A copied command can attract a
spurious candidate, so approval requires fingerprint comparison. WSL may
stop between uses. Never imply boot persistence without successful service
verification. Validate distribution integrity and the existing unconfigured
installation upgrade before any rollout.
