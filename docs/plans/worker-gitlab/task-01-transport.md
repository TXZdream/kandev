---
id: "01-transport"
title: "Authorize GitLab queries before allocation"
status: completed
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-INTEGRATIONS-WORKER-GITLAB-001
acceptance_criteria:
  - AC-INTEGRATIONS-WORKER-GITLAB-001.2
  - AC-INTEGRATIONS-WORKER-GITLAB-001.3
  - AC-INTEGRATIONS-WORKER-GITLAB-001.4
system_design:
  - ../../specs/integrations/system-design/worker-gitlab.md
---

# Task 01 Authorize GitLab queries before allocation

## Summary and scope

Add the opt-in SDK extension, plugin manifest/version handling, relay installation binding and workspace checks, local policy approval and account probe. Document the wire contract and local operator steps.

## Out of scope

Workspace config persistence and UI.

## Acceptance

- Two devices with identical project names cannot cross scopes.
- An old plugin remains usable for normal executor tasks.
- A busy device responds to a probe without creating an allocation or exposing secrets.


## Verification

```bash
make -C pluginsdk proto test
(cd apps/backend && go test -trimpath -race ./internal/plugins/... -run 'WorkerGitLab|ExecutorProvider' -count=1)
make -C plugins/worker test bundle
```

## Files likely touched

- `pluginsdk/proto/kandev/plugin/v1/plugin.proto`
- `pluginsdk/serve.go`
- `apps/backend/internal/plugins/executor_providers.go`
- `plugins/worker/internal/{provider,relay,worker}`
- `plugins/worker/manifest.yaml`
- `docs/public/plugins-authoring.md`
- `docs/public/plugins-manifest.md`

## Dependencies and risks

Build on the current registered worker and local SDK. Version skew and spoofed device IDs. Test an expired epoch, invalid TLS, token rotation, redirect denial and malformed requests.

## Results

The SDK suite and worker race tests passed. The packaged plugin ran through the relay in TestRegisteredWorker, including a pre-allocation probe, a branch request during a running task and an offline query. Relay tests rejected a different installation scope, workspace, device and revoked device.
