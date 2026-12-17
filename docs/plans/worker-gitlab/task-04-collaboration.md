---
id: "04-collaboration"
title: "Synchronize issues and merge requests"
status: in_progress
wave: 4
depends_on: ["03-checkout"]
plan: "plan.md"
requirements:
  - REQ-INTEGRATIONS-WORKER-GITLAB-003
  - REQ-INTEGRATIONS-WORKER-GITLAB-001
  - REQ-INTEGRATIONS-WORKER-GITLAB-002
acceptance_criteria:
  - AC-INTEGRATIONS-WORKER-GITLAB-003.1
  - AC-INTEGRATIONS-WORKER-GITLAB-003.2
  - AC-INTEGRATIONS-WORKER-GITLAB-003.3
  - AC-INTEGRATIONS-WORKER-GITLAB-001.2
  - AC-INTEGRATIONS-WORKER-GITLAB-001.3
  - AC-INTEGRATIONS-WORKER-GITLAB-001.4
  - AC-INTEGRATIONS-WORKER-GITLAB-002.3
system_design:
  - ../../specs/integrations/system-design/worker-gitlab.md
---

# Task 04 Synchronize issues and merge requests

## Summary and scope

Wire approved issue, MR and pipeline reads, watch recovery and explicit MR creation. Preserve task associations. Add integration docs and run the full private GitLab scenario.

## Out of scope

Merging, pipeline triggers and automatic issue changes.

## Acceptance

- A task launched from an issue can push and create or reuse a linked MR.
- A dropped reply, restart and concurrent submit create at most one MR and preserve the watch cursor.
- Disabled actions and recovery are consistent on desktop and phone.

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

See the [combined preview](plan.md#ascii-ui-preview). Complete UI-02 MR behavior and verify both views.

## Verification

```bash
(cd apps/backend && go test -trimpath -race ./internal/gitlab ./internal/agentctl/server/process -run 'WorkerGitLab|GitLab|MRWatch' -count=1)
make -C plugins/worker test all
(cd plugins/worker && KANDEV_WORKER_E2E=1 go test -race ./tests/e2e -run 'TestWorkerGitLab' -count=1 -timeout 15m)
node scripts/validate-public-docs.mjs
cd apps/web
pnpm run typecheck
pnpm run i18n:check
pnpm e2e:raw --project=chromium tests/gitlab/worker-gitlab.spec.ts
pnpm e2e:raw --project=mobile-chrome tests/gitlab/mobile-worker-gitlab.spec.ts
```

## Files likely touched

- `apps/backend/internal/gitlab/{client,service_search,service_sync,service_task_mr_link,poller}.go`
- `apps/backend/internal/agentctl/server/process/git_pr_providers.go`
- `plugins/worker/internal/worker`
- `apps/web/components/gitlab`
- `apps/web/e2e/tests/gitlab`
- `docs/public/git-operations.md`

## Dependencies and risks

Requires [order 03](task-03-checkout.md). Reconcile ambiguous writes before retry. Record issue imports, branch SHA, MR IID and restart outcomes with sanitized evidence. Never use a real user repository for mutation tests.

## Results

TestWorkerGitLabUncertainWrite passed for a stale source SHA, ambiguous response, suppressed second POST and reconciliation. The agentctl Create MR action uses the allocation socket to verify the checked-out commit locally. Native workspace reads use the typed plugin client. End-to-end watch recovery and live MR association remain unverified.
