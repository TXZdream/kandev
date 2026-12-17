---
id: "01-baseline"
title: "Freeze comparable performance and source measurements"
status: in_progress
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-001
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-002
acceptance_criteria:
  - AC-PLATFORM-RUNTIME-EFFICIENCY-001.1
  - AC-PLATFORM-RUNTIME-EFFICIENCY-001.2
  - AC-PLATFORM-RUNTIME-EFFICIENCY-001.3
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.1
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.2
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.3
system_design:
  - ../../specs/platform/system-design/runtime-efficiency.md
---

# Freeze comparable performance and source measurements

## Summary and scope

Build a thin offline runner and explicit operation registry. Reuse existing browser fixtures, Go test benchmarks and source analyzers. Freeze a reproducible source snapshot including local changes without touching the index. Store hashes and sanitized summaries. Capture all supported capabilities by mapping production entry points to existing checks and uncovered cases. Profile first and rank measured costs including idle CPU, heap, SQL, locks, network bytes, selector visits and frame misses.

## Likely files and dependencies

scripts/runtime-efficiency.py (new), apps/knip.json, apps/web/e2e/helpers/canonical-stream.ts, docs/plans/journey-data-efficiency/. Follow [the manifest](plan.md) for dependencies and shared evidence.

## Risks and exclusions

Historical evidence predates current changes. Exclude production edits and private data.

## Acceptance

- Two unchanged runs establish noise, timer resolution and reproducibility. A deliberately incomplete run fails comparison.
- Freeze per-side debt counts, raw ranges, unresolved candidates, workload manifest, parity matrix and a disjoint evaluation seed set before tuning.

## Verification

Run from the repository root with the harness defined in work order 01.

```bash
python3 scripts/runtime-efficiency.py self-test
python3 scripts/runtime-efficiency.py capture --label baseline
python3 scripts/runtime-efficiency.py capture --label repeat
python3 scripts/runtime-efficiency.py compare baseline repeat --control
```

## Results

Partial. At c7d10901b1, the control pair and missing-workload rejection passed for diagnostic probes only. Knip returned 766 export candidates across the workspace. These include non-production roots and do not establish a dead-code denominator. Full journey captures, detector validation and six frozen source counts remain open.

See [the second measurement](measurement.md) for partial results and outstanding gates.
