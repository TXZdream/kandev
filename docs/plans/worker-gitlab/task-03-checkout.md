---
id: "03-checkout"
title: "Run Git beside the private server"
status: in_progress
wave: 3
depends_on: ["02-connection"]
plan: "plan.md"
requirements:
  - REQ-INTEGRATIONS-WORKER-GITLAB-002
  - REQ-INTEGRATIONS-WORKER-GITLAB-001
  - REQ-INTEGRATIONS-WORKER-GITLAB-003
acceptance_criteria:
  - AC-INTEGRATIONS-WORKER-GITLAB-002.1
  - AC-INTEGRATIONS-WORKER-GITLAB-002.2
  - AC-INTEGRATIONS-WORKER-GITLAB-002.3
  - AC-INTEGRATIONS-WORKER-GITLAB-001.2
  - AC-INTEGRATIONS-WORKER-GITLAB-001.3
  - AC-INTEGRATIONS-WORKER-GITLAB-001.4
  - AC-INTEGRATIONS-WORKER-GITLAB-003.3
system_design:
  - ../../specs/integrations/system-design/worker-gitlab.md
---

# Task 03 Run Git beside the private server

## Summary and scope

Carry the verified allocation scope into the plugin bootstrap. Implement the local Git bridge, enforce placement on all dispatch paths and suppress direct credential injection. Integrate clone, fetch, explicit push and reconnect with task controls.

## Out of scope

Existing directory import and arbitrary network forwarding.

## Acceptance

- An isolated GitLab fixture reachable only by the worker serves the selected branch and receives an allowed push.
- A mismatched device, token leak, denied push, wrong project or missing ref fails the test.
- Restarts retain edits and duplicate requests cannot repeat a push.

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

See the [combined preview](plan.md#ascii-ui-preview). Implement UI-02 placement and push. Recheck UI-01.

## Verification

```bash
(cd apps/backend && go test -trimpath -race ./internal/orchestrator/executor ./internal/agent/runtime/lifecycle -run 'WorkerGitLab|PluginExecutor|GitLab' -count=1)
make -C plugins/worker test all
(cd plugins/worker && KANDEV_WORKER_E2E=1 go test -race ./tests/e2e -run 'TestWorkerGitLab|TestRegisteredWorker' -count=1 -timeout 15m)
cd apps/web
pnpm run typecheck
pnpm run i18n:check
pnpm e2e:raw --project=chromium tests/gitlab/worker-gitlab.spec.ts
pnpm e2e:raw --project=mobile-chrome tests/gitlab/mobile-worker-gitlab.spec.ts
```

## Files likely touched

- `plugins/worker/internal/{wire,worker,supervisor}`
- `plugins/worker/tests/e2e`
- `apps/backend/internal/agent/runtime/lifecycle/executor_plugin.go`
- `apps/backend/internal/orchestrator/executor/{executor_credentials,executor_resume}.go`
- `apps/web/e2e/tests/gitlab`

## Dependencies and risks

Requires [order 02](task-02-connection.md). Prove that auth headers, Git credential queries, task output and remote config never reveal the PAT. Use a unique synthetic secret. Check offline expiry, cancellation, old bindings, simultaneous streams and separate project privileges.

## Results

The worker race suite passed. TestWorkerGitLabSmartHTTP cloned, fetched and pushed against a TLS Git HTTP backend through the socket helper. A separate policy test denied receive-pack and unrelated endpoints. The packaged worker booted with the bridge mounted. The full cloud task workflow against a private GitLab still needs a live trial.
