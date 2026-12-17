---
id: "01-host"
title: "Ship a managed worker endpoint"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-001
  - REQ-EXECUTORS-WORKER-002
  - REQ-EXECUTORS-WORKER-003
  - REQ-EXECUTORS-WORKER-004
acceptance_criteria:
  - AC-EXECUTORS-WORKER-004.1
  - AC-EXECUTORS-WORKER-004.3
  - AC-EXECUTORS-WORKER-001.3
  - AC-EXECUTORS-WORKER-002.3
  - AC-EXECUTORS-WORKER-003.1
system_design:
  - ../../specs/executors/system-design/registered-worker.md
---

# Task 01: Ship a managed worker endpoint

## Summary and scope

Package the provider, daemon and installer with the Linux amd64 host. Add a host-managed relay adapter, pinned origin and scoped lease routes. Preserve external mode and installation identity across upgrades.

## Out of scope

No setup UI, enrollment redesign or silent migration.

## Acceptance

- Provision twice against the same store and restart with an open channel. Prove one installation, one relay owner and successful same-handle reconnect.
- Reject invalid digests, wrong credentials, stale grants and conflicting modes without changing direct executors.
- Verify old standalone CLI and GitLab queries still pass, including a prefixed HTTP and WS transport test.

## Files likely touched

plugins/worker/{Makefile,internal/relay,internal/provider,internal/wire}, apps/backend/{go.mod,internal/backendapp,internal/plugins,internal/agent/runtime/agentctl}, scripts/release/remote-helper-assets.mjs and the actual runtime packaging scripts. Keep artifact validation separate from agentctl helper discovery.

## Dependencies and risks

Artifact drift and competing writers. Check supported full and standard layouts. Exercise a reverse proxy with a nonstandard HTTPS port. Never reserve a device during setup.

## Verification

Run from the root after the [plan prerequisites](plan.md#tests).

```bash
make -C plugins/worker test bundle
(cd apps/backend && go test -trimpath -race ./internal/backendapp ./internal/plugins ./internal/agent/runtime/agentctl -run 'ManagedWorker|WorkerLease|PluginExecutor' -count=1)
node --test scripts/release/remote-helper-assets.test.mjs
make -C apps/backend build-agentctl build-mock-agent
make -C plugins/worker e2e
```

## Results

Built the Linux host and verified setup and restart against an isolated authenticated backend. The packaged standalone worker integration test passed.
