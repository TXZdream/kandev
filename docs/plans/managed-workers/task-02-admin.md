---
id: "02-admin"
title: "Expose worker administration and installation help"
status: done
wave: 2
depends_on: ["01-host"]
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-004
  - REQ-EXECUTORS-WORKER-006
acceptance_criteria:
  - AC-EXECUTORS-WORKER-004.1
  - AC-EXECUTORS-WORKER-004.2
  - AC-EXECUTORS-WORKER-004.3
  - AC-EXECUTORS-WORKER-006.3
system_design:
  - ../../specs/executors/system-design/registered-worker.md
---

# Task 02: Expose worker administration and installation help

## Summary and scope

Add the authenticated workspace-scoped setup and inventory API. Wire Settings navigation, search, prerequisites, empty inventory, external mode and installation instructions. Surface the approved unconfigured provider case.

## Out of scope

No invitation redemption or changes to existing GitLab credentials.

## Acceptance

- An eligible administrator can open setup and read localized Linux and WSL2 instructions before pairing, even when HTTPS is missing.
- A non-admin or wrong workspace cannot read inventory or mutate setup through direct API calls.
- An external installation retains its route and receives actionable help. No unfinished action appears enabled.

## Files likely touched

apps/backend/internal/backendapp/{services,helpers}.go and new worker management handlers, apps/web/src/settings-routes.tsx, apps/web/lib/settings/executor-settings-routes.ts, apps/web/components/settings, apps/web/src/locales and docs/public/executors.md.

## Dependencies and risks

Requires the managed endpoint. Test cached data after a workspace switch and admin demotion. Keep browser cookies off device routes.

## ASCII UI preview

### UI-01: Settings > Workers, first visit

```text
Desktop                                     Phone
Settings / Workers         [Add worker]     < Workers
Workspace [Private v]                       [Private v]
No machines connected                       No machines connected
[Installation help]                         [Add worker]
HTTPS unavailable [Check again]              [Installation help]
External relay [View instructions]           [Check again]
```

Help stays available when setup is blocked. Show the external row only for external mode. AC-EXECUTORS-WORKER-004.1 through 004.3.

Grouping and action order are required. Spacing and names are illustrative. Use existing UI tokens and all locales. Keep navigation and footer actions outside one scrolling body with safe-area padding. Use compact desktop controls, 44 px coarse targets, keyboard focus return and announced progress. Verify at 360 px without horizontal scrolling. Test these flows in the desktop and mobile specs below.

## Verification

Run from the root after the [plan prerequisites](plan.md#tests).

```bash
(cd apps/backend && go test -trimpath -race ./internal/backendapp -run 'WorkerAdmin|ManagedWorker' -count=1)
(cd apps/web && pnpm run typecheck && pnpm run i18n:check)
(cd apps/web && pnpm exec vitest run components/settings/worker-management.test.tsx components/settings/plugin-executor-profile.test.tsx)
(cd apps/web && pnpm e2e:run --host --shards 1 --project chromium tests/settings/worker-admin.spec.ts)
(cd apps/web && pnpm e2e:run --host --shards 1 --project mobile-chrome tests/settings/mobile-worker-admin.spec.ts)
node scripts/validate-public-docs.mjs
```

## Results

Verified authenticated setup and inventory, administration boundaries and settings discovery. The auth browser spec covers installation help, pairing and revocation at desktop and 360 px widths using simulated inventory.
