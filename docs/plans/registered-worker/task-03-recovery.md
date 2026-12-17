---
id: "03-recovery"
title: "Recover and retire exact allocations"
status: in_progress
wave: 3
depends_on: ["02-execution"]
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-003
  - REQ-EXECUTORS-WORKER-001
  - REQ-EXECUTORS-WORKER-002
acceptance_criteria:
  - AC-EXECUTORS-WORKER-003.1
  - AC-EXECUTORS-WORKER-003.2
  - AC-EXECUTORS-WORKER-003.3
  - AC-EXECUTORS-WORKER-001.3
  - AC-EXECUTORS-WORKER-002.1
  - AC-EXECUTORS-WORKER-002.2
  - AC-EXECUTORS-WORKER-002.3
system_design:
  - ../../specs/executors/system-design/registered-worker.md
---

# Task 03 Recover and retire exact allocations

## Summary and scope

Reconcile operation receipts and runtime identity. Exercise disconnect, process death, revocation, timeout and repeated cleanup. Document deployment, trust, retained files and local recovery. Add the packaged acceptance harness.

## Out of scope

Cross-machine migration, pooling and publication.

## Acceptance

- Fault injection proves one launch per operation and no successor damage.
- The supervisor stops expired processes while preserving edits.
- The disposable installation passes the full workflow with host execution disabled.

## Verification

Use the [plan](plan.md) checkout and environment. Add the named tests as
part of this order. Check the output includes executed tests.

```bash
go test -race ./... -count=1
make all KANDEV_TOOLING="$KANDEV_ROOT/apps/backend"
KANDEV_WORKER_E2E=1 go test -race -v ./tests/e2e -run '^TestRegisteredWorker$' -count=1 -timeout 15m
```

## Files likely touched

- `internal/relay`
- `internal/worker`
- `internal/supervisor`
- `server`
- `tests/e2e`
- `README.md`

## Dependencies and risks

Requires [02-execution](task-02-execution.md). Disconnected cleanup can remain pending. Test local evidence import without reopening a revoked channel.

## Results

Partial verification. Run `make -C plugins/worker e2e` and `make -C plugins/worker test` at the repository root. The live picker and full backend restart remain open.

| AC suffix | Scenario and assertion | Result |
| --- | --- | --- |
| 001.3 | Revocation closes streams and refuses old keys | Passed in TestConnectRevoke and TestRevokedCleanup |
| 002.1 | CLI enrollment and task API use the same worker as the picker | CLI and isolated profile API passed separately. Picker dispatch pending |
| 002.2 | Simultaneous sessions admit one and policy denial never falls back | TestReservation passed. Host fallback regression passed |
| 002.3 | Expired and stale grants cannot reach another service | Stale connection and wrong port rejected. Expiry checked for execution lease |
| 003.1 | Restart plugin, relay, worker daemon and backend separately, reconnect surviving runtime, replay lost provision response once | Plugin, relay and worker CLI passed. Full host restart pending |
| 003.2 | Interrupt network beyond grace, verify stopped unit and retained edits | Passed with aged heartbeat and file presence check |
| 003.3 | Cancel during allocation, retry offline destroy, import revoked cleanup proof and replay stale destroy against successor | TestStaleCleanupAndInstallation, TestStagingRejectsTamperingAndLateStart and TestRevokedCleanup passed |

Provider pause and merged work are excluded because this provider supports one
allocation without suspension. Test temporary disconnect within grace instead.
