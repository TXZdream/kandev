---
id: "03-launch"
title: "Select and run an agent on the chosen device"
status: done
wave: 3
depends_on: ["02-profiles"]
plan: "plan.md"
requirements:
  - REQ-AGENTS-WORKER-DISCOVERY-003
acceptance_criteria:
  - AC-AGENTS-WORKER-DISCOVERY-003.1
  - AC-AGENTS-WORKER-DISCOVERY-003.2
  - AC-AGENTS-WORKER-DISCOVERY-003.3
system_design:
  - ../../specs/agents/system-design/worker-agent-discovery.md
---

# Select and run an agent on the chosen device

## Summary and scope

Intersect agent options with the selected worker, link recovery to
the device row and recheck dispatch in the backend and sandbox. Document
the controller-only workflow in docs/public/executors.md. Exclude fallback
placement, vendor login automation and external relay changes.

## Likely files, dependencies and risks

apps/web/components/task-create-dialog-{computed,setup}.ts,
apps/web/hooks/domains/settings/use-worker-management.ts,
apps/backend/internal/agent/runtime/lifecycle/{executor_plugin,worker_native}.go,
plugins/worker/internal/supervisor/process.go and plugins/worker/tests/e2e/managed_test.go.
CLI presence can mask missing ACP dependencies.
Requires 02-profiles. Follow the [plan](plan.md) for fixtures and prerequisites.

## Implementation acceptance

- Switching devices blocks stale or locked incompatible choices.
- Prove a worker-only Codex prompt reaches the intended sandbox and fails safely after revocation.
- Host-only actions and unrelated executor selections stay unchanged.

## ASCII UI preview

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

## Verification

Run from the repository root. Extend both browser suites for this view.

```bash
(cd apps/web && pnpm exec vitest run components/task-create-dialog-computed.test.ts && pnpm run typecheck && pnpm run i18n:check)
(cd apps/backend && go test -trimpath -tags fts5 ./internal/agent/runtime/lifecycle -run 'WorkerAgentDiscovery|WorkerNativeAuth' -count=1)
make -C plugins/worker test e2e
node scripts/validate-public-docs.mjs
(cd apps/web && pnpm e2e:run --host --shards 1 --project auth tests/auth/worker-agent-discovery.spec.ts)
(cd apps/web && pnpm e2e:run --host --shards 1 --project mobile-chrome tests/auth/mobile-worker-agent-discovery.spec.ts)
```

## Results

The lifecycle checks, worker race tests and managed and standalone integration cases passed. The managed test issued ACP initialize, session creation and a prompt to a fixture in the worker sandbox, with a marker requiring the mounted Codex proof. Task selector tests, i18n and public docs checks passed. The local tsrs binary requires a newer glibc, so verification used pnpm exec tsc --noEmit --incremental false. Live paid provider execution was excluded. Both Playwright checks passed (one auth, one mobile-chrome) using --no-build after rebuilding the delivery fixture for the source freshness check. The browser tests cover grouping, offline actions and sign-in cancellation. Profile persistence and sandbox execution were verified separately.
