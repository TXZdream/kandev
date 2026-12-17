---
id: "01-locations"
title: "Show worker locations and sign in"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-AGENTS-WORKER-DISCOVERY-001
acceptance_criteria:
  - AC-AGENTS-WORKER-DISCOVERY-001.1
  - AC-AGENTS-WORKER-DISCOVERY-001.2
  - AC-AGENTS-WORKER-DISCOVERY-001.3
system_design:
  - ../../specs/agents/system-design/worker-agent-discovery.md
---

# Show worker locations and sign in

## Summary and scope

Combine authorized worker inventory with the host list. Keep enrollment,
auth mode, profile writes and task placement unchanged. Reuse the worker
login controls in Settings. Cover current and older workers, duplicate names,
host scan failure, two workspaces, revoke during login and independent retry.

## Likely files, dependencies and risks

apps/backend/internal/workeradmin/api.go, apps/web/hooks/domains/settings/use-agent-page-state.ts,
apps/web/app/settings/agents/page.tsx, apps/web/components/settings/worker-native-auth.tsx
and all locale files. A slow response can expose a previous selection.
Use the existing managed worker API. Follow the [plan](plan.md) for fixtures and prerequisites.

## Implementation acceptance

- One agent groups host and worker rows without changing local detection.
- A login targets only the selected worker and updates that row.
- Changing scope clears stale data and phone controls remain reachable.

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

## Verification

Run from the repository root. Extend both browser suites for this view.

```bash
(cd apps/backend && go test -trimpath -tags fts5 ./internal/workeradmin -run 'WorkerAgentDiscovery' -count=1)
(cd apps/web && pnpm exec vitest run app/settings/agents/page.test.tsx && pnpm run i18n:check)
(cd apps/web && pnpm e2e:run --host --shards 1 --project auth tests/auth/worker-agent-discovery.spec.ts)
(cd apps/web && pnpm e2e:run --host --shards 1 --project mobile-chrome tests/auth/mobile-worker-agent-discovery.spec.ts)
```

## Results

WorkerAgentDiscovery, workeradmin and the four targeted Vitest suites passed (51 web cases total). The browser smoke test paired an isolated worker and exercised sign-in cancellation at 1200 px and 360 px. Host detection and worker data remain separate. Both Playwright checks passed (one auth, one mobile-chrome) using --no-build after rebuilding the delivery fixture for the source freshness check. The browser tests cover grouping, offline actions and sign-in cancellation. Profile persistence and sandbox execution were verified separately.
