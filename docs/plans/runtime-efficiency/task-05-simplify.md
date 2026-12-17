---
id: "05-simplify"
title: "Consolidate repeated logic and simplify complex functions"
status: in_progress
wave: 4
depends_on: ["04-retirement"]
plan: "plan.md"
requirements:
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-002
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-001
acceptance_criteria:
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.1
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.2
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.3
  - AC-PLATFORM-RUNTIME-EFFICIENCY-001.3
system_design:
  - ../../specs/platform/system-design/runtime-efficiency.md
---

# Consolidate repeated logic and simplify complex functions

## Summary and scope

Work down both ranked inventories in small domain-local batches. Consolidate clones only where inputs, permission checks, side effects and failure behavior agree. Simplify branching through explicit invariants and early exits. Replay success and fault cases against the previous implementation after each batch.

## Likely files and dependencies

apps/web/lib/state/, apps/web/components/, apps/backend/internal/, apps/web/oxlint.config.mjs and apps/backend/.golangci.yml as read-only rule sources. Follow [the manifest](plan.md) for dependencies and shared evidence.

## Risks and exclusions

Avoid shared abstractions across unrelated domains, artificial splitting, suppression or replacement of conditionals by opaque dispatch tables.

## Acceptance

- Each side independently meets both clone and complexity limits. Explain retained cases.
- Changed domain suites and source audit show no newly unreachable code or capability loss.

## Verification

Run from the repository root with the harness defined in work order 01.

```bash
python3 scripts/runtime-efficiency.py audit --against "$BASE_INVENTORY" --inventory "$CANDIDATE_INVENTORY" --metric all
(cd apps/web && pnpm run lint && pnpm run typecheck)
make -C apps/backend test
```

## Results

No verified full-source denominators yet. Do not infer complexity or duplicate reductions from the diff size.

See [the second measurement](measurement.md) for partial results and outstanding gates.
