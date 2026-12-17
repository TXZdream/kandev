---
id: "02-execution"
title: "Run a task through plugin_remote"
status: done
wave: 2
depends_on: ["01-enrollment"]
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-002
  - REQ-EXECUTORS-WORKER-001
acceptance_criteria:
  - AC-EXECUTORS-WORKER-002.1
  - AC-EXECUTORS-WORKER-002.2
  - AC-EXECUTORS-WORKER-002.3
  - AC-EXECUTORS-WORKER-001.3
system_design:
  - ../../specs/executors/system-design/registered-worker.md
---

# Task 02 Run a task through plugin_remote

## Summary and scope

Implement the seven provider RPCs, vault configuration, isolated supervisor, bootstrap, control and instance routing. Deliver a working vertical slice with conservative unknown outcomes during failures.

## Out of scope

Automatic reconciliation after restart and publishing.

## Acceptance

- The packaged provider completes a real helper session with Git, terminal, files and streamed updates.
- Concurrent or unauthorized launches fail.
- Invalid grants and unrelated ports fail closed.

## Verification

Use the [plan](plan.md) checkout and environment. Add the named tests as
part of this order. Check the output includes executed tests.

```bash
go test -race ./server/... ./internal/... ./tests/execution/... -count=1
make package-host verify-package-host KANDEV_TOOLING="$KANDEV_ROOT/apps/backend"
```

## Files likely touched

- `manifest.yaml`
- `internal/provider/plugin.go`
- `internal/relay`
- `internal/worker`
- `internal/supervisor`
- `tests/execution`

## Dependencies and risks

Requires [01-enrollment](task-01-enrollment.md). Check actual helper bind mode, instance discovery, callback reachability and service manager isolation before exposing a profile.

## Results

Passed on WSL2. The archive verifier accepted the provider. TestRegisteredWorker exercised the packaged gRPC plugin, real agentctl, mock-agent startup, file creation, Git status, shell startup and both WebSocket upgrades. TestReservation and TestStaleCleanupAndInstallation cover identity and capacity. No live model was used.
