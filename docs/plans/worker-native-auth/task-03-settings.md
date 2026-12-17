---
id: "03-settings"
title: "Native sign-in controls and task recovery"
status: in_progress
wave: 3
depends_on: ["02-launch"]
plan: "plan.md"
requirements:
  - REQ-EXECUTORS-WORKER-AUTH-001
  - REQ-EXECUTORS-WORKER-AUTH-002
  - REQ-EXECUTORS-WORKER-AUTH-003
acceptance_criteria:
  - AC-EXECUTORS-WORKER-AUTH-001.1
  - AC-EXECUTORS-WORKER-AUTH-001.2
  - AC-EXECUTORS-WORKER-AUTH-001.3
  - AC-EXECUTORS-WORKER-AUTH-002.1
  - AC-EXECUTORS-WORKER-AUTH-002.2
  - AC-EXECUTORS-WORKER-AUTH-002.3
  - AC-EXECUTORS-WORKER-AUTH-003.3
system_design:
  - ../../specs/executors/system-design/worker-native-auth.md
---

# Native sign-in controls and task recovery

## Summary and scope

Deliver the profile selector, agent controls, Workers links and task guidance.
Localize all supported languages and regenerate Traditional Chinese and pseudo
catalogs. Document consent location, trusted task access and logout limits.
Exclude controller login changes and unrelated settings redesign.

## Acceptance

- Save, reload and switch back without losing previous selections. Keep login operations on the selected device and preserve task drafts.
- Both browser projects cover verified success, local continuation, expired attempts, retry, logout, unsupported worker, offline and permission loss.
- Check focus, touch controls, long translated labels, keyboard and 360 px overflow. Clear transient data on navigation.

## Files, dependencies and risks

Requires 02-launch. Use apps/web/components/settings/{plugin-executor-credentials.ts,plugin-executor-profile-page.tsx,profile-edit/remote-auth-section.tsx,worker-management.tsx}, hooks/domains/settings/use-worker-management.ts, components/task-create-dialog-setup.ts, src/locales and docs/public/executors.md. Use the existing Antigravity dialog as a layout reference. Prevent stale polling after switching workers.

## ASCII UI preview

### UI-01: Settings > Workers > Executor profile

```text
Desktop                                      Phone
Office Linux / Agent authentication          < Office Linux
(o) Native on worker  ( ) Managed            Authentication [Native v]
All agents in this profile                   Trusted tasks use this account
Trusted tasks use this account               Antigravity   [Sign in]
Antigravity   Signed out  [Sign in]          Codex         [Manage]
Codex         Ready       [Manage]           [Save]
[Save]                                       +--------------------------+
                                             | Antigravity / Signing in |
Managed                                      | Finish on Office Linux   |
[ ] Copy authentication files                | [Check again] [Cancel]   |
[ ] API key [Select secret]                  +--------------------------+
```

### UI-02: Native sign-in and recovery

```text
Checking...                 Offline                 [Retry]
Waiting for consent         Finish on Office Linux  [Cancel]
Device authorization        [Open provider]         [Cancel]
Ready                       [Sign in again]         [Sign out]
Expired                     [Retry]
Busy / Revoked / Upgrade required                   [Details]
```

Keep the source above agent actions. Save a mode change before login.
Show confirmation before logout. Use a compact desktop dialog and a phone
bottom drawer with fixed title and actions, scrolling content, 44 px touch
targets and keyboard focus return. Status changes use a live region. Keep
labels localized. Spacing and sample names are illustrative. Both views cover
AC-EXECUTORS-WORKER-AUTH-001.1 and AC-EXECUTORS-WORKER-AUTH-002.1 through .3 in the desktop and mobile browser checks.

## Verification

Use the [plan](plan.md) for fixtures and criterion mapping. Run from the root.

```bash
(cd apps/web && pnpm run typecheck && pnpm run i18n:check && pnpm exec vitest run components/settings/plugin-executor-credentials.test.ts components/settings/worker-native-auth.test.tsx)
(cd apps/web && pnpm e2e:run --host --shards 1 --project auth tests/auth/worker-native-auth.spec.ts)
(cd apps/web && pnpm e2e:run --host --shards 1 --project mobile-chrome tests/auth/mobile-worker-native-auth.spec.ts)
node scripts/validate-public-docs.mjs
```

## Results

Implemented localized profile controls, task readiness and user documentation. Verified profile save, reload, login and cancellation in desktop and 360 px browser smoke tests with a disposable worker. The planned persistent browser suites remain outstanding.
