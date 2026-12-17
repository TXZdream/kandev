---
status: draft
system: platform
requirements:
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-001
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-002
---

# Runtime efficiency system design

## Requirement mapping

| Requirement | Design sections |
| --- | --- |
| REQ-PLATFORM-RUNTIME-EFFICIENCY-001 | Control flow, Observability |
| REQ-PLATFORM-RUNTIME-EFFICIENCY-002 | Failure and recovery, Persistence and security, Source accounting |

## Components and responsibilities

Platform owns comparison across runtime boundaries. [Journey loading](journey-data-loading.md), [session refresh](../../ui/system-design/session-refresh-efficiency.md) and [viewport delivery](viewport-bounded-session-delivery.md) retain their existing budgets and recovery rules. Domain services own authorization and durable truth.

## Control flow

Trace browser action through HTTP or WebSocket admission, repository read or commit, projection, Zustand update and the first frame showing the correct result. Use local monotonic spans on each side. Never subtract clocks across processes. Include queue wait, serialization, retries and catch-up in the appropriate spans. On streaming input measure lag for intermediate events and final convergence.

- In the mounted task view, trace actual consumers before changing `useChatAutoScroll` in `components/task/simple/task-chat.tsx`. Compare its message and tool count with a full recomputation after append, replacement, prepend, replay, eviction and session switches. Reuse stable per-session results for unchanged inputs. If streaming copies arrays, measure the remaining scan before adding incremental bookkeeping. Invalidate with session data and release on eviction. Preserve manual scroll position, jump behavior and older history.
- For Today, trace both `TodayBadgeBridge` and `useTodaySources`. Skip unnecessary disabled-source computation inside selectors while preserving hooks, failed rows, holds, partial counts and re-enable refresh. Do not conflate badge IDs with full rows.
- Follow `useAgentChatStatuses` through the Office chat-status handler to `AgentChatStatuses`. Inspect query plans with skewed author histories. The existing task and creation-time index does not encode author or the ID tie-breaker. Compare actual work before choosing a query change. Keep latest user and agent IDs independently ordered by creation time then ID, delivery and retry status, and empty chats. Include update cost and both database engines in any index evaluation.
- If concurrent reads dominate, share only equivalent authorized work within the same identity, workspace, request parameters and generation. Preserve cancellation per subscriber, schedule a trailing refresh for intervening changes and discard obsolete results. Keep the five-second foreground refresh and visibility recovery. No new protocol, persistent cache or global event bus.

## Failure and recovery

Check stale completions after identity switches, transient failure followed by recovery, revoked access, disconnect and restart. Preserve the last authorized Office result on transient failure and clear on denial. Never delay a revocation behind a successful stale response. Unchanged writes retain transaction, durability and idempotency boundaries. Revert a failing optimization independently and replay its evidence.

## Persistence and security

Use disposable synthetic stores. Preserve historical settings, migrations, external plugin surfaces and all supported execution modes. No schema change is assumed. Follow persistence guidance before any index migration. Keep traces free of payloads, secrets and real identifiers. Use bounded operation names per [observability guidance](../../../agent-observability.md).

## Observability

Register journeys before profiling. Measure web work from decoded input or user action through state reconciliation and committed rendering, with network wait separated by trace spans. Measure backend ingress through completed response or corresponding event dispatch. Track end-to-end through the first correct frame independently, including network and external waits. Count all work until quiescence. Use fixed-rate arrivals to expose queuing. Report lost, failed and timed-out operations separately and block a pass on missing outcomes.

Use identical optimized builds apart from source revision, resource limits, browser, storage snapshots, arrival schedules and instrumentation. Alternate baseline and candidate over at least five paired runs and 200 observations per cell per run. Reset cold state separately from warmed runs. Report nearest-rank percentiles and paired run bootstrap 95% intervals. Require the lower speedup bound to meet the target. Repeat noisy controls and flag inconclusive differences. Never infer a speedup from query counts or a sum of stage percentiles.

## Source accounting

Freeze tools, source roots, generated-file provenance, thresholds and entry points before changes. Include first-party production TS/TSX/JS in web and runtime packages and Go in backend including commands. Track moved logic across roots. Inventory tests, fixtures, generated and vendor code separately with fixed exclusions. Report each side and totals.

| Measure | Reproducible unit |
| --- | --- |
| Dead code | Union of non-comment executable or declaration tokens in proven unreachable files, symbols and branches. Count nested ranges once. |
| Duplication | Excess tokens beyond one canonical occurrence per normalized clone group of at least 150 tokens. Ignore comments and whitespace, normalize local names, preserve operators and external symbols. Resolve overlaps longest first then by path and offset. Also audit shorter identical functions and existing duplicate rules. |
| Complexity | Distinct functions exceeding cyclomatic 15 or cognitive 20 for web, 30 for Go. Count each once and show both distributions, including suppressed cases. |

Use Knip with production roots and Go reachability across supported binaries, build tags and platforms. Check routes, dynamic imports, registries, reflection, plugin contracts, wire consumers, upgrade readers and side effects manually. Tests alone neither prove nor disprove production use. Record uncertain candidates separately. Resolve classification disputes symmetrically on both snapshots with an audit trail. Never silently shrink a denominator.

For each count B require candidate C <= floor(B / 100). Report zero-to-zero as maintained. Verify seeded positive and negative controls for detectors. Inspect extracted helpers for coherent ownership and compare aggregate branch counts, churn and allocations to catch superficial splitting or centralized switches.
