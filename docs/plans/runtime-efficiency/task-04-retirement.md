---
id: "04-retirement"
title: "Remove proven dead paths on both sides"
status: in_progress
wave: 3
depends_on: ["02-interactive","03-runtime"]
plan: "plan.md"
requirements:
  - REQ-PLATFORM-RUNTIME-EFFICIENCY-002
acceptance_criteria:
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.1
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.2
  - AC-PLATFORM-RUNTIME-EFFICIENCY-002.3
system_design:
  - ../../specs/platform/system-design/runtime-efficiency.md
---

# Remove proven dead paths on both sides

## Summary and scope

Reconcile the full inventory against runtime and public entry points. Start with the five disconnected controls from ec64ea24a7 and trace hideSessionsDropdown to its last consumer. Investigate Quick Chat ordering and removeTabReference independently. Check Go registrations and embedded assets. Retire obsolete mocks alongside replacement coverage.

## Likely files and dependencies

apps/web/components/task/sessions-dropdown.tsx, apps/web/components/quick-chat/quick-chat-tab-strip.tsx, apps/web/components/task/chat/, apps/web/components/threads/, apps/backend/cmd/, apps/backend/internal/. Follow [the manifest](plan.md) for dependencies and shared evidence.

## Risks and exclusions

Dynamic consumers may be invisible to imports. Exclude unsupported guesses, migrations and externally callable contracts.

## Acceptance

- Every removal links to evidence, retained tests and a rollback boundary.
- Both dead-token counts meet their thresholds with no unreviewed new findings.

## Verification

Run from the repository root with the harness defined in work order 01.

```bash
(cd apps/web && pnpm exec vitest run components/task/chat/chat-input-toolbar.test.tsx components/task/chat/chat-input-toolbar-composer.test.tsx components/quick-chat/quick-chat-history-order.test.ts)
python3 scripts/runtime-efficiency.py audit --against "$BASE_INVENTORY" --inventory "$CANDIDATE_INVENTORY" --metric dead
```

## Results

Partial. Removed the disconnected TranscriptNavGroup, obsolete hideSessionsDropdown prop forwarding and stale mocks. The tablet and phone cases check the real trigger. Retain the session lifecycle, auto-scroll, Threads and Quick Chat candidates pending reconciliation with removal navigation, E2E and history behavior.

See [the second measurement](measurement.md) for partial results and outstanding gates.
