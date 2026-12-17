---
created: 2026-12-17
status: in_progress
requirements:
  - REQ-INTEGRATIONS-WORKER-GITLAB-001
  - REQ-INTEGRATIONS-WORKER-GITLAB-002
  - REQ-INTEGRATIONS-WORKER-GITLAB-003
system_design:
  - ../../specs/integrations/system-design/worker-gitlab.md
legacy_specs: []
---

# GitLab through a registered worker

## Scope and sequence

Implement [requirements](../../specs/integrations/requirements/worker-gitlab.md)
using the [design](../../specs/integrations/system-design/worker-gitlab.md) and [decision](../../decisions/2026-12-17-worker-gitlab-connector.md).
The integration owns the GitLab connection. Extend the in-tree worker module
and SDK without creating a second GitLab provider. Preserve standalone local
and direct GitLab operation. Personal checkout discovery is separate.

- [x] [Authorize GitLab queries before allocation](task-01-transport.md)
- [ ] [Select a worker in GitLab settings](task-02-connection.md)
- [ ] [Run Git beside the private server](task-03-checkout.md)
- [ ] [Synchronize issues and merge requests](task-04-collaboration.md)

Execute sequentially. Publish no partial connector to existing deployments.
Fail closed on unsupported methods until the matching UI and runtime are ready.

## Compatibility and verification

| Mode | Route and authority | Expected result and evidence |
| --- | --- | --- |
| Existing direct | Native PAT or glab | Unchanged direct client and MR regression suites |
| Worker v1 connector | Workspace, installation, device and approved origin | Authenticated typed RPC over outbound WSS, exercises all four orders |
| Old worker or plugin | Missing capability | Ordinary worker tasks remain available, connector unavailable |
| Offline or changed scope | No alternative credentials | No host network call, cached state marked stale and writes disabled |

Run commands from repository root with Go and Node 24 available. Build
agentctl and mock-agent before the worker harness. Use separate temporary
state and an isolated GitLab test service. Assert zero cloud GitLab requests
with an instrumented transport, including error paths. Check all named new
tests actually run. Extend one desktop and one phone flow incrementally.
Existing direct settings and registered-worker tests remain regressions.

## ASCII UI preview

UI-01. Settings > Integrations > GitLab, saved connection. Desktop uses
the existing settings group. On phones the picker opens an inset bottom
drawer. Keep Save below the current test result in the scrolling page.

```text
Desktop
Connection   [Registered worker v]      Phone
Profile      [Office Linux      v]      Connection
Origin       gitlab.internal            [Registered worker v]
Access       Read only                  [Office Linux      v]
Cloud data   [View details]             gitlab.internal
[Test connection] [Save]                Read only  [Details]
                                        [Test connection]
Offline: Worker unavailable [Retry]     [Save]
No profile: [Set up worker]             +-- Select profile --+
Testing...  [Save disabled]             | Office Linux    * |
                                        | Home (offline)    |
                                        +-------------------+
```

UI-02. New Task and task Git actions, shared order. Phone uses the existing
full-width selection rows and bottom drawer. Desktop uses existing selectors.

```text
Repository   [team/backend v]
Branch       [feature/one  v]
Executor     [Office Linux v]
[Start task]
Offline: retry / Start disabled
[Push] [Create MR]  Disabled: read-only worker
```

Required order, disclosure, permission and retry states map UI-01 to
AC-INTEGRATIONS-WORKER-GITLAB-001.1, .3 and .4, UI-02 to 002.1 through
002.3 and 003.2 through 003.3. Names and spacing are illustrative.
Use shared data hooks, translated copy, keyboard focus, 44 px touch targets,
safe-area padding and no horizontal overflow. Test with the desktop and
mobile GitLab specs in the work orders.

## Risks and results

The SDK, relay, worker and host connection are implemented. The packaged worker passed a TLS fixture run with a running agent, offline handling and reconnection. A separate Git smart HTTP test exercised clone, fetch and push. The Linux host and web app built successfully. Desktop and mobile settings smoke tests passed. The task controls still rely on server-side enforcement of per-project write permissions. A live trial must cover task creation, watch recovery and MR association. Worker grants allow task code
to exercise approved Git access. Test scope isolation, local-only secret
handling and denial after policy changes first. A live private-network trial
requires an operator-approved test project and a trusted CA.
