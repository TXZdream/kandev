---
created: 2026-12-18
status: implemented
requirements:
  - REQ-AGENTS-WORKER-DISCOVERY-001
  - REQ-AGENTS-WORKER-DISCOVERY-002
  - REQ-AGENTS-WORKER-DISCOVERY-003
system_design:
  - ../../specs/agents/system-design/worker-agent-discovery.md
legacy_specs: []
---

# Worker agent discovery implementation plan

## Overview

Connect managed worker inventory to Settings and New Task. Start with
location evidence, then provision reusable profiles before enabling launch.
See the [requirements](../../specs/agents/requirements/worker-agent-discovery.md)
and [system design](../../specs/agents/system-design/worker-agent-discovery.md). Existing worker sign-in remains a dependency.

## Scope and risks

Cover authorized managed devices, including existing WSL pairings, with
no host CLI prerequisite. Preserve external relays and existing credential
selection. Avoid leaking private inventory, recreating deleted profiles,
or confusing installed tools with ready adapters. Do not move credentials
or install software remotely.

## Work orders

1. [Show worker locations and sign in](task-01-locations.md).
2. [Provision missing agent profiles once](task-02-profiles.md) after 01-locations.
3. [Select and run an agent on the chosen device](task-03-launch.md) after 02-profiles.

## ASCII UI preview

### UI-01: Show worker locations and sign in

```text
Settings > Agents, expanded on desktop
[Workspace v]                         [Refresh]
Codex
  Office WSL    Signed in             [Manage]
  Lab Linux     Signed out            [Sign in]
Antigravity
  Host          Installed             [Update]
  Office WSL    Signed in             [Manage]
Claude
  Lab Linux     Offline
Checking devices...  /  Scan failed   [Retry]

Phone
[Workspace v] [Refresh]
Codex
  Office WSL
  Signed in    [Manage]
  Lab Linux
  Signed out   [Sign in]
  +--------------------+
  | Sign in on Lab     |
  | Device code        |
  | [Open provider]    |
  | [Cancel]           |
  +--------------------+
```

AC-AGENTS-WORKER-DISCOVERY-001.1, AC-AGENTS-WORKER-DISCOVERY-001.2, AC-AGENTS-WORKER-DISCOVERY-001.3 map to the desktop and mobile browser checks below.
Rows show alternate states. Preserve action order and location labels.
Names and spacing are illustrative. Scroll the content with visible focus,
wrap long labels, keep drawer actions fixed and use localized 44 px touch targets.

### UI-02: Provision missing agent profiles once

```text
Settings > Agents, same stack on desktop and phone
Codex / Office WSL
  Preparing profile...
  Setup failed       [Retry]
  Codex              [Edit profile]
```

AC-AGENTS-WORKER-DISCOVERY-002.1, AC-AGENTS-WORKER-DISCOVERY-002.2 map to the desktop and mobile browser checks below.
Rows show alternate states. Preserve action order and location labels.
Names and spacing are illustrative. Scroll the content with visible focus,
wrap long labels, keep drawer actions fixed and use localized 44 px touch targets.

### UI-03: Select and run an agent on the chosen device

```text
New Task, shared control order
Executor   [Office WSL v]
Agent      [Codex      v]
Ready             [Start]
Signed out      [Sign in]
Missing adapter   [Help]
Offline  [Start disabled]
```

AC-AGENTS-WORKER-DISCOVERY-003.1, AC-AGENTS-WORKER-DISCOVERY-003.2, AC-AGENTS-WORKER-DISCOVERY-003.3 map to the desktop and mobile browser checks below.
Rows show alternate states. Preserve action order and location labels.
Names and spacing are illustrative. Scroll the content with visible focus,
wrap long labels, keep drawer actions fixed and use localized 44 px touch targets.

## Verification strategy

Use a clean host without Codex, two paired worker fixtures with different
tools, one host and worker overlap, and a second unauthorized scope.
Start with the authenticated worker-admin.spec.ts pattern. Add the two
browser suites in order 01 and extend them in each wave. Compare UI-01
through UI-03 at desktop and 360 px, including keyboard focus and failures.
Use disposable identities and a deterministic ACP fixture. For UI-03
verify the worker marker, task result and absence of host invocation.
Run each order's shell block from the repository root after installing
dependencies in fresh checkouts with `(cd apps && pnpm install --frozen-lockfile)`.

```bash
(cd apps/backend && go test -trimpath -tags fts5 ./internal/workeradmin -run 'WorkerAgentDiscovery' -count=1)
(cd apps/web && pnpm exec vitest run app/settings/agents/page.test.tsx && pnpm run i18n:check)
(cd apps/web && pnpm e2e:run --host --shards 1 --project auth tests/auth/worker-agent-discovery.spec.ts)
(cd apps/web && pnpm e2e:run --host --shards 1 --project mobile-chrome tests/auth/mobile-worker-agent-discovery.spec.ts)
(cd apps/backend && go test -race -trimpath -tags fts5 ./internal/agent/settings/controller ./internal/workeradmin -run 'WorkerAgentProfile|ProfileReconciler' -count=1)
(cd apps/web && pnpm exec vitest run app/settings/agents/page.test.tsx)
(cd apps/web && pnpm exec vitest run components/task-create-dialog-computed.test.ts && pnpm run typecheck && pnpm run i18n:check)
(cd apps/backend && go test -trimpath -tags fts5 ./internal/agent/runtime/lifecycle -run 'WorkerAgentDiscovery|WorkerNativeAuth' -count=1)
make -C plugins/worker test e2e
node scripts/validate-public-docs.mjs
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
git diff --check -- docs/plans/worker-agent-discovery
git status --short -uall -- docs/plans/worker-agent-discovery
```
