---
id: "04-operations"
title: "Manage connected machines and task selection"
status: in_progress
wave: 4
depends_on: ["03-pair"]
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-001
  - REQ-EXECUTORS-WORKER-002
  - REQ-EXECUTORS-WORKER-003
  - REQ-EXECUTORS-WORKER-005
  - REQ-EXECUTORS-WORKER-006
acceptance_criteria:
  - AC-EXECUTORS-WORKER-001.2
  - AC-EXECUTORS-WORKER-001.3
  - AC-EXECUTORS-WORKER-002.1
  - AC-EXECUTORS-WORKER-002.2
  - AC-EXECUTORS-WORKER-003.1
  - AC-EXECUTORS-WORKER-003.2
  - AC-EXECUTORS-WORKER-003.3
  - AC-EXECUTORS-WORKER-005.3
  - AC-EXECUTORS-WORKER-006.1
  - AC-EXECUTORS-WORKER-006.2
  - AC-EXECUTORS-WORKER-006.3
system_design:
  - ../../specs/executors/system-design/registered-worker.md
---

# Task 04: Manage connected machines and task selection

## Summary and scope

Deliver live details, rename, revocation, cleanup state and device selection across Settings, GitLab and New Task. Replace managed raw-ID creation with the wizard. Link help from the legacy editor.

## Out of scope

No deletion of local files, monitoring dashboard, automatic task movement or change to direct GitLab auth.

## Acceptance

- Verify one actual task through the selected machine, unchanged binding after rename and no fallback after the device goes offline.
- Revoke while busy and offline, verify immediate denial, pending cleanup, signed confirmation and isolation from a successor.
- Desktop and phone expose the same actions. Existing profiles, plugin settings and non-worker task selectors retain their behavior.

## Files likely touched

plugins/worker/internal/relay/{admin,cleanup,enroll}.go, apps/backend/internal/{backendapp,task/service,orchestrator/executor}, apps/web/components/settings/{plugin-executor-profile-dialog,plugin-executor-profile-page,executor-profiles-card}.tsx, apps/web/components/gitlab/worker-connection.tsx, apps/web/components/task-create-dialog-setup.ts, docs/public/{executors,git-operations}.md.

## Dependencies and risks

Requires paired profiles. Fence old events after reconnect, reload and workspace change. Verify previously linked GitLab profiles still reference the same ID.

## ASCII UI preview

### UI-03: Workers, inventory and details

```text
Desktop list                Details            Phone card -> detail
[Private v] [Add worker]    Office [Rename]    < Office [More]
Office   Busy     Now       Owner / version    Busy / last seen
Laptop   Offline  3h        Agents / GitLab    Owner / agents
Lab      Revoked  1d        Local files        GitLab [Settings]
Stale [Refresh]             [Revoke]           Files [View]
[Loading...]                Cleanup pending    [Revoke]
```

Loading, stale and pending are alternate states. Confirm revocation in a dialog or phone sheet naming the device and impact. AC-EXECUTORS-WORKER-006.1 through 006.3.

### UI-04: Executors > Registered Worker and New Task

```text
Current new profile            Managed profile        Phone picker
Name [       ] Required        Office Linux           < Machine
Worker ID [             ]      Only me / Private      Office    Online
Retention unknown              Files kept locally     Laptop   Offline
[Create profile]               [Manage workers]        [Add worker]
                               Task [Office v]        [Use Office]
```

The current column represents the reported dialog. The managed path replaces it with linked profiles. Disabled rows explain the reason. AC-EXECUTORS-WORKER-002.2, 005.3 and 006.3.

Grouping and action order are required. Spacing and names are illustrative. Use existing UI tokens and all locales. Keep navigation and footer actions outside one scrolling body with safe-area padding. Use compact desktop controls, 44 px coarse targets, keyboard focus return and announced progress. Verify at 360 px without horizontal scrolling. Test these flows in the desktop and mobile specs below.

## Verification

Run from the root after the [plan prerequisites](plan.md#tests).

```bash
make -C apps/backend build-agentctl build-mock-agent
make -C plugins/worker test e2e
(cd apps/backend && go test -trimpath -race ./internal/backendapp ./internal/task/service ./internal/orchestrator/executor ./internal/gitlab -run 'Worker|ExecutorAdmission' -count=1)
(cd apps/web && pnpm run typecheck && pnpm run i18n:check)
(cd apps/web && pnpm exec vitest run components/settings/worker-management.test.tsx components/settings/plugin-executor-profile.test.tsx)
(cd apps/web && pnpm e2e:run --host --shards 1 --project chromium tests/settings/worker-operations.spec.ts)
(cd apps/web && pnpm e2e:run --host --shards 1 --project mobile-chrome tests/settings/mobile-worker-operations.spec.ts)
node scripts/validate-public-docs.mjs
```

## Results

Verified rename and offline revocation through the host and ran the packaged standalone session integration test. The managed prefix passed the same packaged mock-agent session, GitLab, reconnect, expiry and cleanup scenarios. Busy cleanup on a physical target remains unverified.
