---
status: draft
system: platform
created: 2026-12-17
owners:
  - kandev
---

# Runtime efficiency requirements

## Overview

Platform owns comparative performance and compatibility across the web client and Go runtime. Each domain retains its existing behavior. A critical path is a complete operation registered before optimization, with fixed start, completion and workload definitions.

## Requirements

### REQ-PLATFORM-RUNTIME-EFFICIENCY-001: Responsive operation

**Intent:** Users can work faster with equally complete and current information.

**User story:** As a workspace member, I want responsive navigation and live updates even when other agents are busy.

#### Acceptance criteria

- **AC-PLATFORM-RUNTIME-EFFICIENCY-001.1:** Each registered frontend and backend critical path shall independently reach a candidate P95 at most 1% of baseline P95 for each registered target workload. Report absolute timings, ratios and uncertainty separately. Missing evidence or an unresolved measurement floor shall leave the target unverified.
- **AC-PLATFORM-RUNTIME-EFFICIENCY-001.2:** Every journey shall report action-to-correct-frame P50, P95 and P99, failures, throughput and resource usage. Reject regressions in responsiveness, freshness, successful completion or resource bounds across target and control workloads. Preserve all existing tighter budgets.
- **AC-PLATFORM-RUNTIME-EFFICIENCY-001.3:** The same production algorithms shall handle unfamiliar identities, sizes, distributions and event orders. No benchmark detection, precomputed answers, hidden deferred work, selective sampling or reduced fidelity shall contribute to a pass.

### REQ-PLATFORM-RUNTIME-EFFICIENCY-002: Maintainable implementation with capability parity

**Intent:** Maintainers can change shared behavior safely without carrying redundant implementations.

**User story:** As an operator, I want existing clients, data and workflows to keep working through the upgrade.

#### Acceptance criteria

- **AC-PLATFORM-RUNTIME-EFFICIENCY-002.1:** Dead production code volume, duplicate production code volume and over-limit function count shall each fall by at least 99% against frozen measurements, independently for web and backend. Zero baselines shall remain zero. Include new debt and report unresolved candidates.
- **AC-PLATFORM-RUNTIME-EFFICIENCY-002.2:** Preserve supported routes, controls, keyboard and touch interactions, accessibility, localization, history, drafts, ordering, notifications, permissions, plugins, API and event contracts, persistence, upgrades and failure recovery. Any observable loss blocks acceptance regardless of speed.
- **AC-PLATFORM-RUNTIME-EFFICIENCY-002.3:** Every removal shall have reachability or equivalent replacement evidence. Preserve compatibility paths and behavioral assertions. Rule suppression, file relocation, cosmetic rewrites and weaker coverage shall never earn credit.

## Out of scope

Changing product functionality, reducing supported workloads or claiming a multiplier for external model execution.

## Implementation Plans

- [Runtime efficiency](../../../plans/runtime-efficiency/plan.md)
