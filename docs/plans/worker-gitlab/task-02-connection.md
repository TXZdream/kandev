---
id: "02-connection"
title: "Select a worker in GitLab settings"
status: in_progress
wave: 2
depends_on: ["01-transport"]
plan: "plan.md"
requirements:
  - REQ-INTEGRATIONS-WORKER-GITLAB-001
  - REQ-INTEGRATIONS-WORKER-GITLAB-002
  - REQ-INTEGRATIONS-WORKER-GITLAB-003
acceptance_criteria:
  - AC-INTEGRATIONS-WORKER-GITLAB-001.1
  - AC-INTEGRATIONS-WORKER-GITLAB-001.2
  - AC-INTEGRATIONS-WORKER-GITLAB-001.3
  - AC-INTEGRATIONS-WORKER-GITLAB-001.4
  - AC-INTEGRATIONS-WORKER-GITLAB-002.1
  - AC-INTEGRATIONS-WORKER-GITLAB-003.3
system_design:
  - ../../specs/integrations/system-design/worker-gitlab.md
---

# Task 02 Select a worker in GitLab settings

## Summary and scope

Persist the workspace binding, resolve a worker client and connect health, discovery, verification and branch reads to the existing settings and repository pickers. Include additive migrations, non-copyable bindings and translations. Keep task launch gated until local Git is available.

## Out of scope

Git pack transfer and mutations.

## Acceptance

- A real workspace can test, save and reopen the connection without a cloud PAT.
- Direct mode, failed saves and stale probe results preserve the correct binding.
- Both screen sizes search nested projects and refresh branches without a host network route.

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

See the [combined preview](plan.md#ascii-ui-preview). Implement UI-01 and repository discovery in UI-02.

## Verification

```bash
(cd apps/backend && go test -trimpath -race ./internal/gitlab ./internal/task/service -run 'WorkerGitLab|GitLabConfig|RemoteRepository' -count=1 && go run ./cmd/sqlguard ./internal && go test -trimpath -race ./internal/persistence/storeconformance -count=1)
cd apps/web
pnpm run typecheck
pnpm run i18n:check
pnpm e2e:raw --project=chromium tests/gitlab/worker-gitlab.spec.ts
pnpm e2e:raw --project=mobile-chrome tests/gitlab/mobile-worker-gitlab.spec.ts
```

## Files likely touched

- `apps/backend/internal/gitlab/{service_config,store_config,store,models}.go`
- `apps/backend/internal/task/service/workspace_remote_provider.go`
- `apps/web/components/gitlab/gitlab-settings.tsx`
- `apps/web/hooks/domains/workspace/use-repository-branches.ts`
- `apps/web/src/locales`
- `apps/web/e2e/tests/gitlab`

## Dependencies and risks

Requires [order 01](task-01-transport.md). Use the tagged upgrade fixture and KANDEV_TEST_POSTGRES_DSN for PostgreSQL. Test workspace switches, inaccessible devices, empty results, revoked access and absence of token fields.

## Results

GitLab configuration tests passed with a workspace-bound worker, no execution token, a rejected cross-workspace copy and invalidation after deletion. All eight settings browser unit tests passed. Chromium and mobile Chrome passed the worker mode smoke test with Git 2.56.1, a rebuilt host and SPA, and the unrelated fixture freshness check skipped. Targeted TypeScript diagnostics passed for all six changed web source files. A live profile save from the browser remains unverified. The system typecheck runner requires a newer glibc than this environment provides.
