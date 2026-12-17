---
id: "06-acceptance"
title: "Verify generalization and enforce regression checks"
status: blocked
wave: 5
depends_on: ["05-simplify"]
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

# Verify generalization and enforce regression checks

## Summary and scope

Run the frozen matrix and unseen distributions on the integrated result. Replay the capability inventory with desktop, phone, plugin, upgrade and failure checks. Keep deterministic work-count and parity checks in existing suites. Run timing comparisons on controlled hosts. Publish sanitized per-cell results, detector ranges, confidence intervals, unresolved risks and rollback instructions.

## Likely files and dependencies

scripts/runtime-efficiency.py, apps/web/e2e/tests/performance/, apps/backend/internal/, docs/plans/runtime-efficiency/. Follow [the manifest](plan.md) for dependencies and shared evidence.

## Risks and exclusions

No averaging across paths, hardware changes, sample selection or approval of missing evidence. Exclude performance claims from shared CI timing alone.

## Acceptance

- All registered ratios and six source gates pass separately with full parity. Negative controls detect dropped work and detector drift.
- For a miss, identify the limiting span and measured lower bound, reopen the owning work and repeat. Keep blocked if constraints preclude the target.

## Verification

Run from the repository root with the harness defined in work order 01.

```bash
(cd apps/web && pnpm e2e:run --project chromium tests/performance/dense-workbench-correctness.spec.ts)
(cd apps/web && pnpm e2e:run --project mobile-chrome tests/performance/mobile-dense-workbench-correctness.spec.ts)
make -C apps/backend test
(cd apps/web && pnpm run typecheck && pnpm run test)
python3 scripts/runtime-efficiency.py capture --label candidate
python3 scripts/runtime-efficiency.py compare baseline candidate --strict
python3 scripts/runtime-efficiency.py audit --against "$BASE_INVENTORY" --inventory "$CANDIDATE_INVENTORY" --metric all
```

## Results

No release acceptance. Independent paths and source targets remain unverified. The operator separately authorized the incremental rollout. See [deployment evidence](increment-2026-12-17.md).

See [the second measurement](measurement.md) for partial results and outstanding gates.
