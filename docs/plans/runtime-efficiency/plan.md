---
created: 2026-12-17
status: draft
requirements:
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-001
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-002
system_design:
  - ../../specs/platform/system-design/runtime-efficiency.md
legacy_specs: []
---

# Runtime efficiency implementation plan

## Overview

Apply the [requirements](../../specs/platform/requirements/runtime-efficiency.md) and [system design](../../specs/platform/system-design/runtime-efficiency.md) to the current checkout. Establish reproducible evidence before editing runtime code. The prior [journey investigation](../journey-data-efficiency/evidence.md) supplies methods only. No rendered changes are intended.

## Work orders

| Wave | Outcome | Depends on |
| --- | --- | --- |
| 1 | [01-baseline Freeze comparable performance and source measurements](task-01-baseline.md) | None |
| 2 | [02-interactive Reduce interactive web and delivery work](task-02-interactive.md) | baseline |
| 2 | [03-runtime Reduce backend work and contention](task-03-runtime.md) | baseline |
| 3 | [04-retirement Remove proven dead paths on both sides](task-04-retirement.md) | interactive, runtime |
| 4 | [05-simplify Consolidate repeated logic and simplify complex functions](task-05-simplify.md) | retirement |
| 5 | [06-acceptance Verify generalization and enforce regression checks](task-06-acceptance.md) | simplify |

## Frozen workload matrix

| User journey | Frontend boundary | Backend boundary | Completion oracle |
| --- | --- | --- | --- |
| Launch and navigate Today | Bootstrap decode through usable dashboard | Authorized boot and inbox reads through response | Correct workspace, counts, partial states and usable actions |
| Open and switch tasks | Selection and hydration through rendered detail | Task and session reads through delivery | Selected identity, history, drafts and unread state |
| Send and stream a turn | Submit to local acknowledgement rendering and each event to commit, separately | Admission through durable acknowledgement and each accepted update to dispatch, separately | Ordered content, tool output, final reply and no duplicate mutations |
| Reconnect and resume | Replay through current view | Subscription recovery through catch-up delivery | Same visible history, permissions, cursor and focus |
| Office status | Response decode through status commit | Authorized status request through serialized reply | Latest authorized reply and retry state, unchanged freshness |

Measure user action through correct painted result for each row, including change-to-visible lag for Office. Separate cold and warm, desktop and phone, SQLite and PostgreSQL, single and concurrent clients. Start with 10, 1,000 and 10,000 tasks, vary conversation length independently from short to 10,000 messages and include idle, burst and sustained mixed traffic. Register exact supported combinations, fixed rates and seeds before changes. All applicable rows and sizes are targets. Controls include empty, denied, degraded and interrupted flows. Hold back new seeds, intermediate sizes, skewed author ratios and reordered delivery for independent replay against both revisions. Preserve existing workload limits without clipping test data.

## Verification and risks

Work order 01 creates the proposed runner used by subsequent commands. Keep both snapshots and identical harness versions available for held-out tests. Compare each intervention to baseline and its immediate parent. Track wall time, CPU, peak and retained memory, GC, SQL work, lock wait, bytes, queue depth, frames and catch-up lag. Include input and final state hashes and count every expected output. Never use private production data. Test affected domain suites after every batch and run E2E projects sequentially.

A fixed frame interval, storage sync or mandatory authorization may dominate a path. Report the measured floor and maximum plausible improvement. Never move the start or stop point to hide it. Unknown reachability blocks deletion. Revert an unsafe batch independently. Record each unmet criterion and retain pending or blocked status until independently verified.

## Results

The operator authorized an incremental rollout with the measured insertion cost on 2026-12-17. The complete efficiency targets remain open. [Increment evidence](increment-2026-12-17.md) distinguishes local probes from production checks.

See [measurement and remaining gaps](measurement.md) for the second increment and the source inventory format.
