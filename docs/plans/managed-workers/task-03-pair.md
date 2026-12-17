---
id: "03-pair"
title: "Install and pair a machine from the wizard"
status: done
wave: 3
depends_on: ["02-admin"]
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-001
  - REQ-EXECUTORS-WORKER-004
  - REQ-EXECUTORS-WORKER-005
  - REQ-EXECUTORS-WORKER-006
acceptance_criteria:
  - AC-EXECUTORS-WORKER-001.1
  - AC-EXECUTORS-WORKER-001.3
  - AC-EXECUTORS-WORKER-004.2
  - AC-EXECUTORS-WORKER-005.1
  - AC-EXECUTORS-WORKER-005.2
  - AC-EXECUTORS-WORKER-005.3
  - AC-EXECUTORS-WORKER-006.3
system_design:
  - ../../specs/executors/system-design/registered-worker.md
---

# Task 03: Install and pair a machine from the wizard

## Summary and scope

Deliver the verified command, local preflight, service or foreground startup, signed challenge and approval, durable progress, and private profile reconciliation. Link to the existing task selector on success.

## Out of scope

No native Windows daemon, unattended pairing or automatic privilege escalation.

## Acceptance

- A clean Linux host and WSL2 can pair through the same HTTPS address. Verify a failed digest executes nothing and a copied command alone grants no access.
- Race expiry, cancellation, demotion and approval. Reuse and late candidates fail. Recover a lost approval response without creating another device.
- Inject failure after approval and after profile persistence. Reload and retry yield one private profile and one authorized task choice.

## Files likely touched

plugins/worker/{cmd/kandev-worker,internal/worker,internal/relay/enroll.go,tests/e2e}, apps/backend/internal/task/service/{service_resources,executor_provider_profiles}.go, apps/backend/internal/backendapp, apps/web/components/settings, plugins/worker/README.md.

## Dependencies and risks

Requires admin setup. Keep profile writes transactional, compare fingerprints against a real terminal, test WSL shutdown and reconnect, inspect process arguments and captured logs for secrets.

## ASCII UI preview

### UI-02: Add worker, installation and approval

```text
Desktop dialog                               Phone full screen
Add worker / 2 of 3                 [x]      < Install       2/3
Private > [Linux] [WSL2]                     [Linux] [WSL2]
Network access / requirements                Requirements [View]
[Verified command              ] [Copy]     [Copy command]
Waiting for connection... 09:59              Waiting... 09:59
Office Linux / fingerprint 91AE...           Office Linux
[Cancel]              [Confirm match]        91AE... [Compare]
Expired [New invitation]                     [Confirm match]
Profile failed [Retry save]                  [Cancel]
```

Show one step or failure at a time. Confirm only the selected candidate after comparison. Success shows Open device and New Task. AC-EXECUTORS-WORKER-005.1 through 005.3.

Grouping and action order are required. Spacing and names are illustrative. Use existing UI tokens and all locales. Keep navigation and footer actions outside one scrolling body with safe-area padding. Use compact desktop controls, 44 px coarse targets, keyboard focus return and announced progress. Verify at 360 px without horizontal scrolling. Test these flows in the desktop and mobile specs below.

## Verification

Run from the root after the [plan prerequisites](plan.md#tests).

```bash
make -C plugins/worker test all
make -C apps/backend build-agentctl build-mock-agent
(cd plugins/worker && KANDEV_WORKER_E2E=1 go test -race ./tests/e2e -run 'ManagedPairing|RegisteredWorker' -count=1 -timeout 15m)
(cd apps/backend && go test -trimpath -race ./internal/task/service ./internal/backendapp -run 'WorkerProfile|WorkerPairing' -count=1)
(cd apps/web && pnpm run typecheck && pnpm run i18n:check)
(cd apps/web && pnpm exec vitest run components/settings/worker-management.test.tsx components/settings/plugin-executor-profile.test.tsx)
(cd apps/web && pnpm e2e:run --host --shards 1 --project chromium tests/settings/worker-pairing.spec.ts)
(cd apps/web && pnpm e2e:run --host --shards 1 --project mobile-chrome tests/settings/mobile-worker-pairing.spec.ts)
node scripts/validate-public-docs.mjs
```

## Results

Ran the worker race suite and paired the packaged CLI over local TLS. An isolated server created one private profile and retained revocation after restart.
