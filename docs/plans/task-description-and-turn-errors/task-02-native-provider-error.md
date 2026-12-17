---
id: "02-native-provider-error"
title: "Decode native Antigravity gateway failures"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-AGENTS-ANTIGRAVITY-ACP-013
acceptance_criteria:
  - AC-AGENTS-ANTIGRAVITY-ACP-013.1
  - AC-AGENTS-ANTIGRAVITY-ACP-013.2
  - AC-AGENTS-ANTIGRAVITY-ACP-013.3
system_design:
  - ../../specs/agents/system-design/antigravity-acp-agent.md
---

# Decode native Antigravity gateway failures

## Summary and files likely touched

In apps/backend/internal/agentctl/acpcompat/antigravity_errors.go, extend ParseAntigravityNativeErrorPayload with the existing protobuf protowire library.
Validate a bounded type 17 record and length-delimited fields 24, 3, 2 in sequence. Require the anchored provider error with matching HTTP 502 status.
Return HTTPStatus 502 and a constant safe detail through the existing routingerr provider branch.
Skip stack field 3 inside the error envelope. Fail closed on malformed, ambiguous or unsupported binary input. Preserve JSON and plain text.
Exercise server/adapter/transport/acp/antigravity_outcome.go and the session error UI with synthetic evidence only.

## Out of scope

Gateway configuration, automatic retries, changing completion rules, CLI heuristics and historical message rewrites.

## Acceptance

1. Extend acpcompat/antigravity_errors_test.go with TestAntigravityNativeErrorPayloadBinary for valid, truncated, wrong-field, secret-bearing and oversized records (.1).
2. Extend acp/antigravity_outcome_test.go to prove a current error after assistant output emits one failure, with no success, replay or stale failure next turn (.2, .3).
3. Extend the desktop and mobile ACP continuity fixtures below with the normalized 502 summary and check dismissal and next prompt (.1 through .3).

## ASCII UI preview

[Combined preview](plan.md#ascii-ui-preview)

### UI-02. Conversation after a failed turn

```text
Earlier reply stays visible
Before                     After
! An error occurred        ! Antigravity: 502 Bad Gateway
[Dismiss turn error]       [Dismiss turn error]
> Technical details        > Technical details
```

For AC-AGENTS-ANTIGRAVITY-ACP-013.1 through .3, verify the safe cause above existing actions in the transcript.
Keep disclosure conditional on safe details. On phones wrap the summary above the touch actions.
Exact wording follows existing provider formatting. Retain localized controls.

## Verification

From the repository root, run the new regression first and repeat after implementation.

```bash
set -e
(cd apps/backend && go test -trimpath -tags fts5 ./internal/agentctl/acpcompat ./internal/agentctl/server/adapter/transport/acp ./internal/agent/runtime/routingerr -run Antigravity)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/session/(mobile-)?acp-prompt-error-continuity.spec.ts')
```

## Dependencies

None.

## Risks

Vendor fields are private. Never copy production records into fixtures or infer a gateway owner.

## Results

The binary parser and adapter follow-up tests failed on raw binary text before the fix.
All three targeted Go packages and the mock prompt-error tests passed after the fix.
The provider-unavailable path now carries a fixed HTTP 502 summary. Unknown binary
records expose no payload. Existing retry policy remains in force. A synthetic failure
before any output exercised the pre-result retry path. The reported case produced
assistant output first, so the fixture now emits a partial reply before failing.

The managed browser run passed 11 of 12 cases. The remaining reload test targeted
an obsolete tab selector. After switching it to the history list, its focused rerun
passed (1 of 1). Desktop and phone both preserved partial output and displayed the
normalized summary. The desktop follow-up reused the execution. Mobile dismissal
preserved the historical message. No preview discrepancy remained.

Rebuilt the mock with make -C apps/backend build-mock-agent after the initial full
build. Used --no-build and KANDEV_E2E_SKIP_FRESHNESS=1 for these session checks
because only mock code changed after the application binaries were built.
Targeted Go lint, Oxlint and Prettier checks passed. No live prompt was sent.
