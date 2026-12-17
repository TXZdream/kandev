---
id: "02-profiles"
title: "Provision missing agent profiles once"
status: done
wave: 2
depends_on: ["01-locations"]
plan: "plan.md"
requirements:
  - REQ-AGENTS-WORKER-DISCOVERY-002
acceptance_criteria:
  - AC-AGENTS-WORKER-DISCOVERY-002.1
  - AC-AGENTS-WORKER-DISCOVERY-002.2
system_design:
  - ../../specs/agents/system-design/worker-agent-discovery.md
---

# Provision missing agent profiles once

## Summary and scope

Reconcile supported tools on linking, reconnect and startup. Include
existing paired devices. Preserve deletions and disabled profiles. Refresh
browser choices and expose scoped retry. Exclude device-specific model probes,
schema changes and changes to the default executor.

## Likely files, dependencies and risks

apps/backend/internal/agent/settings/controller/{agent_discovery,reconciler}.go,
apps/backend/internal/workeradmin/manager.go, apps/web/app/settings/agents/page.tsx
and the agent catalogue store. Check host seeding races and interrupted writes.
Requires 01-locations. Follow the [plan](plan.md) for fixtures and prerequisites.

## Implementation acceptance

- Concurrent startup and reconnect produce one default without opening Settings.
- Retry preserves edits, siblings and deleted profiles and publishes changes.

## ASCII UI preview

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

## Verification

Run from the repository root. Extend both browser suites for this view.

```bash
(cd apps/backend && go test -race -trimpath -tags fts5 ./internal/agent/settings/controller ./internal/workeradmin -run 'WorkerAgentProfile|ProfileReconciler' -count=1)
(cd apps/web && pnpm exec vitest run app/settings/agents/page.test.tsx)
(cd apps/web && pnpm e2e:run --host --shards 1 --project auth tests/auth/worker-agent-discovery.spec.ts)
(cd apps/web && pnpm e2e:run --host --shards 1 --project mobile-chrome tests/auth/mobile-worker-agent-discovery.spec.ts)
```

## Results

The controller race tests passed, including preservation of existing and deleted profiles. A disposable host without Codex created exactly one Codex profile on first contact and retained that profile and login after a device restart. No provider credentials were used. Both Playwright checks passed (one auth, one mobile-chrome) using --no-build after rebuilding the delivery fixture for the source freshness check. The browser tests cover grouping, offline actions and sign-in cancellation. Profile persistence and sandbox execution were verified separately.
