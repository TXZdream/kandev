---
id: "03-runtime"
title: "Reduce backend work and contention"
status: in_progress
wave: 2
depends_on: ["01-baseline"]
plan: "plan.md"
requirements:
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-001
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-002
acceptance_criteria:
  - AC-PLATFORM-RUNTIME-EFFICIENCY-001.1
  - AC-PLATFORM-RUNTIME-EFFICIENCY-001.2
  - AC-PLATFORM-RUNTIME-EFFICIENCY-001.3
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.2
system_design:
  - ../../specs/platform/system-design/runtime-efficiency.md
---

# Reduce backend work and contention

## Summary and scope

Profile real boot, task reads, writes, stream dispatch and Office status under concurrency. Compare SQL plans, lock time, rows visited and serialization. Reuse existing reader snapshots and batched reads only where consistency allows. Test skewed histories, timestamp ties, missing authors and queued retries. Eliminate overlapping client reads only when equivalent.

## Likely files and dependencies

apps/backend/internal/office/repository/sqlite/agent_chat_status.go, apps/backend/internal/office/agentchat/handler.go, apps/backend/internal/task/service/, apps/web/hooks/domains/office/use-agent-chat-status.ts. Follow [the manifest](plan.md) for dependencies and shared evidence.

## Risks and exclusions

Watch for writer starvation, stale permissions and cross-workspace reuse. Exclude weaker isolation, longer polling intervals and durability changes.

## Acceptance

- Both databases preserve ordering, delivery states and read-after-write behavior during contention. Exercise transient errors, revocation and switch races.
- Record backend P95, write cost and resource changes per path, including unchanged paths.

## Verification

Run from the repository root with the harness defined in work order 01.

```bash
(cd apps/backend && go test -trimpath -tags fts5 -race ./internal/office/agentchat ./internal/office/repository/sqlite -count=1)
(cd apps/web && pnpm exec vitest run hooks/domains/office/use-agent-chat-status.test.ts)
python3 scripts/runtime-efficiency.py capture --label runtime
```

## Results

Provisional experiment using the frozen Office query. SQLite initially sorted ties in a temporary B-tree. The new seek test failed before the change. Both Office Go packages, the isolated PostgreSQL first-send and replay test, SQL guard and incremental Go lint passed. Write cost and storage grew in the isolated insertion probe. Do not release on this evidence.

See [the second measurement](measurement.md) for partial results and outstanding gates.
