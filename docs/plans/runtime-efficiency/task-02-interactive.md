---
id: "02-interactive"
title: "Reduce interactive web and delivery work"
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

# Reduce interactive web and delivery work

## Summary and scope

Follow traces from launch and Today through task selection, active stream and reconnect. Optimize the largest measured costs first. Reuse stable inputs, isolate unrelated subscriptions, and eliminate redundant hydration only where consumer and authorization scopes match. Check the simple chat is mounted before attributing any cost. Compare the optimized state against full replay.

## Likely files and dependencies

apps/web/components/task/simple/task-chat.tsx, apps/web/lib/state/slices/session/selectors.ts, apps/web/components/today-inbox/use-today-sources.ts, apps/web/lib/state/hydration/hydrator.ts. Follow [the manifest](plan.md) for dependencies and shared evidence.

## Risks and exclusions

Stale counts or lost focus can masquerade as fewer renders. Exclude layout changes, skipped updates and history caps.

## Acceptance

- Loading, streaming, replacing same-length content, replay, manual scroll, unread state and foreground recovery match on desktop and phone.
- Record web and delivery P95 deltas by operation and repeat the profile for remaining costs.

## Verification

Run from the repository root with the harness defined in work order 01.

```bash
(cd apps/web && pnpm exec vitest run components/task/simple/task-chat.test.tsx hooks/domains/today-inbox lib/today-inbox src/spa-routes.today-inbox.test.ts)
(cd apps/web && pnpm e2e:run --project chromium tests/performance/dense-workbench-correctness.spec.ts)
(cd apps/web && pnpm e2e:run --project mobile-chrome tests/performance/mobile-dense-workbench-correctness.spec.ts)
python3 scripts/runtime-efficiency.py capture --label interactive
```

## Results

Provisional experiment using the frozen selector sources. Both new scan tests failed before the change. The selector, TaskChat, Today and routing run passed 61 tests in 11 files. No full journey latency claim.

See [the second measurement](measurement.md) for partial results and outstanding gates.
