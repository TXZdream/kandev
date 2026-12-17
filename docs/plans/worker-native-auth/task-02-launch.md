---
id: "02-launch"
title: "Bind native identity to task execution"
status: in_progress
wave: 2
depends_on: ["01-login"]
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-AUTH-001
  - REQ-EXECUTORS-WORKER-AUTH-003
acceptance_criteria:
  - AC-EXECUTORS-WORKER-AUTH-001.1
  - AC-EXECUTORS-WORKER-AUTH-001.2
  - AC-EXECUTORS-WORKER-AUTH-001.3
  - AC-EXECUTORS-WORKER-AUTH-003.1
  - AC-EXECUTORS-WORKER-AUTH-003.2
  - AC-EXECUTORS-WORKER-AUTH-003.3
system_design:
  - ../../specs/executors/system-design/worker-native-auth.md
---

# Bind native identity to task execution

## Summary and scope

Persist and validate the existing mode, resolve admission and deliver the verified
runtime binding through provisioning and recovery. Keep controller login, Git
credentials and non-worker executor behavior unchanged. Exclude UI changes.

## Acceptance

- New and edited profiles round-trip both choices. Managed selections survive toggles. Native launches never receive controller agent credentials.
- Two allocations across a restart reuse only the correct identity. Wrong variants, successors, shared workspaces and stale generations fail closed.
- Existing managed, GitLab, external relay and unrelated plugin cases still pass.

## Files, dependencies and risks

Requires 01-login. Use apps/backend/internal/{task/service/executor_provider_profiles.go,executors/authmode,agent/runtime/lifecycle,orchestrator/executor} and plugins/worker/internal/{provider/plugin.go,wire/api.go,supervisor/process.go}. Exercise replay, renewed leases, overlapping allocation and logout, resume after mode change, and stale ownership. Avoid leaking auth files into persisted workspace state.


## Verification

Use the [plan](plan.md) for fixtures and criterion mapping. Run from the root.

```bash
(cd apps/backend && go test -trimpath -tags fts5 ./internal/executors/authmode ./internal/task/service ./internal/agent/runtime/lifecycle ./internal/orchestrator/executor -run 'NativeAuth|AuthMode|ExecutorProviderProfile' -count=1)
make -C apps/backend build-agentctl build-mock-agent
make -C plugins/worker test e2e
```

## Results

Implemented launch binding and isolated provider directories. Registered worker integration tests passed for managed and standalone relays. Antigravity requires the agy CLI. Live provider task execution remains unverified.
