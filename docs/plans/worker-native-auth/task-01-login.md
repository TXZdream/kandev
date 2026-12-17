---
id: "01-login"
title: "Worker sign-in and local identity"
status: in_progress
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-AUTH-002
  - REQ-EXECUTORS-WORKER-AUTH-003
acceptance_criteria:
  - AC-EXECUTORS-WORKER-AUTH-002.1
  - AC-EXECUTORS-WORKER-AUTH-002.2
  - AC-EXECUTORS-WORKER-AUTH-003.2
  - AC-EXECUTORS-WORKER-AUTH-003.3
system_design:
  - ../../specs/executors/system-design/worker-native-auth.md
---

# Worker sign-in and local identity

## Summary and scope

Negotiate a bounded control protocol, authorize every action and implement local
login, probe, cancellation, reauthentication and logout. Begin with Antigravity
and exercise each runtime in the compatibility matrix. Include a worker-local
continuation for interactive prompts. Keep task launches and UI out of scope.

## Acceptance

- A matching owner completes login and sees a fresh verified result. Unauthorized, offline, revoked, unsupported and busy attempts cannot begin.
- Duplicate, expired and stale operations cannot replace another identity. Cancel and logout leave task files intact.
- Check both directions of the wire, API errors and logs for credential leakage using sentinel values.

## Files, dependencies and risks

Start with the existing managed transport. Include the verified upgrade path from the plan. Extend apps/backend/internal/workeradmin/api.go and plugins/worker/{managed,internal/wire,internal/relay,internal/worker,cmd/kandev-worker}. Reuse agent runtime definitions through typed IDs across the module boundary. Avoid importing backend internals. Fake provider processes must cover terminal-only and callback variants.


## Verification

Use the [plan](plan.md) for fixtures and criterion mapping. Run from the root.

```bash
(cd plugins/worker && go test -race ./internal/worker ./internal/relay ./tests/e2e -run 'NativeAuth|ManagedPairing' -count=1)
(cd apps/backend && go test -trimpath -tags fts5 ./internal/workeradmin -run 'NativeAuth|WorkerAdmin' -count=1)
```

## Results

Implemented scoped sign-in, cancellation, verification and sign-out. Worker race tests and a real paired test worker with a simulated Codex CLI covered the flow. Live provider authorization remains untested.
