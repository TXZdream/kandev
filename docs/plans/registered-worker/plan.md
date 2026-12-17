---
created: 2026-12-17
status: in_progress
requirements:
  - REQ-EXECUTORS-WORKER-001
  - REQ-EXECUTORS-WORKER-002
  - REQ-EXECUTORS-WORKER-003
system_design:
  - ../../specs/executors/system-design/registered-worker.md
legacy_specs: []
---

# Implementation plan for registered workers

## Overview and scope

Deliver [registered worker requirements](../../specs/executors/requirements/registered-worker.md)
through the [worker design](../../specs/executors/system-design/registered-worker.md) and [relay decision](../../decisions/2026-12-17-registered-worker-relay.md).
Pair one Linux or WSL2 worker to a private workspace, then prove placement
and recovery. No pool, sandbox, host patch, new UI or marketplace submission.

## Technical approach

The requested monorepo layout keeps the Go module in `plugins/worker`.
Build the provider from server and internal/provider, binaries under cmd,
and package only the provider with the backend tooling. Use the local SDK.
The relay owns its device database. No core schema changes. Existing
plugin_remote clients consume standard connection leases.

| Target | Transport and identity | Evidence | Unsupported case |
| --- | --- | --- | --- |
| Linux amd64 with Bubblewrap | WSS device key and HTTPS allocation grant | Tasks 01 to 03 | Reject missing isolation or incompatible helper |
| WSL2 with equivalent Linux supervisor | Same device protocol | Task 03 exercised on WSL2 | Reject missing user namespaces |
| Existing providers | Unchanged SDK v1 | Existing packaged recovery test | Preserve normal host denial |

## Work orders and tests

- [x] [Pair an outbound worker](task-01-enrollment.md) covers REQ-EXECUTORS-WORKER-001 through enrollment races and identity tests.
- [x] [Run a task through plugin_remote](task-02-execution.md) covers REQ-EXECUTORS-WORKER-002 through transport and placement integration tests.
- [ ] [Recover and retire exact allocations](task-03-recovery.md) covers REQ-EXECUTORS-WORKER-003 through restart and cleanup fault injection.

Run in order. From the Kandev root export `KANDEV_ROOT="$PWD"` and
run `cd plugins/worker`.
Each order lists exact commands there. Test directories and harnesses are
deliverables. Run the unchanged host regression from the Kandev root with
`(cd apps/backend && go test -trimpath ./internal/plugins -run '^TestPluginExecutorPackagedRecovery$' -count=1)`.

## E2E tests

Task 03 uses `tests/e2e/worker_test.go`. Run `make -C plugins/worker e2e`
from the root with agentctl and mock-agent built. The harness launches the
packaged plugin over gRPC against test host callbacks. It exercises the worker
CLI and local TLS relay on WSL2. A separate isolated Kandev launch with local,
worktree and local_docker disabled exercises installation and profile creation.

## Risks and verification results

The isolated host accepted the package, showed the enabled provider and
returned the saved profile through the executors API. The packaged regression
and worker integration tests passed. No live public Kandev API origin was
configured. A task dispatched from the actual Kandev picker through public
ingress and backend restart during that task remain unverified.
