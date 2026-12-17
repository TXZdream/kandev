---
id: "01-enrollment"
title: "Pair an outbound worker"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-001
acceptance_criteria:
  - AC-EXECUTORS-WORKER-001.1
  - AC-EXECUTORS-WORKER-001.2
  - AC-EXECUTORS-WORKER-001.3
system_design:
  - ../../specs/executors/system-design/registered-worker.md
---

# Task 01 Pair an outbound worker

## Summary and scope

Bootstrap the monorepo module using the local SDK. Add relay administration, device storage and authenticated reconnect.

## Out of scope

Provider dispatch and agent execution.

## Acceptance

- Concurrent invitation redemption yields one binding.
- Restart preserves identity and rejects old epochs.
- Revocation and cross-workspace checks terminate unauthorized access.

## Verification

Use the [plan](plan.md) checkout and environment. Add the named tests as
part of this order. Check the output includes executed tests.

```bash
go test -race ./internal/relay/... ./internal/worker/... -count=1
```

## Files likely touched

- `cmd/worker-relay`
- `cmd/kandev-worker`
- `internal/relay`
- `internal/worker`

## Dependencies and risks

Requires the local plugin SDK and local TLS fixtures. Replay, secret exposure and stale online status.

## Results

Passed on WSL2. TestSingleUse, TestConnectRevoke and TestReservation cover redemption races, TLS enrollment, revocation and workspace isolation. The relay CLI also generated an invitation through its private admin socket.
