---
created: 2026-12-17
status: done
requirements:
  - REQ-UI-TASK-DESCRIPTION-001
  - REQ-AGENTS-ANTIGRAVITY-ACP-013
system_design:
  - ../../specs/ui/system-design/task-description-markdown.md
  - ../../specs/agents/system-design/antigravity-acp-agent.md
legacy_specs: []
---

# Task descriptions and Antigravity turn errors

## Overview and scope

Deliver two independent fixes in one wave. Start with description reading, then handle failure reporting.
Keep the existing editing service and error lifecycle. Deployment and upstream service changes are excluded.

## Technical approach

Replace the literal description containers with the existing sanitized Markdown path.
The previous Office AC-46 literal rendering test must change alongside the new contract.

The standalone outcome reader currently converts a private binary record to text.
A bounded wire reader can recognize the verified provider field without storing a vendor schema.
A provider 502 may follow visible output. Its exact network origin is unknown.

| Provider and transport | Shape | Behavior | Evidence or fallback |
| --- | --- | --- | --- |
| Antigravity standalone ACP | Current type 17, binary 24/3/2 | Route confirmed 502 as provider failure | Synthetic wire fixture. Unknown binary stays generic |
| Antigravity standalone ACP | JSON or text | Preserve classifications | Existing parser cases |
| CLI ACP and other agents | No standalone record | Preserve wire handling | Existing adapter tests |

## ASCII UI preview

### UI-01. Task Details and Office reading

```text
Before                 After                  Office edit
Description            Description            Description
## Scope               Scope          [Edit]  | ## Scope      |
- **Build**            * Build                | - **Build**   |
[Docs](https://...)    Docs                   [Cancel] [Save]
```

For AC-UI-TASK-DESCRIPTION-001.1 through .3, verify semantic heading, bold list item and active link in the scrolling body.
Only Office exposes editing. On phones keep a touch-sized edit action beside the label, wrap text and scroll wide blocks locally.
Example wording and spacing are illustrative. Retain existing localized actions and empty state.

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

## Work orders

- [x] [Render task descriptions safely](task-01-description-markdown.md) (done)
- [x] [Decode native Antigravity gateway failures](task-02-native-provider-error.md) (done)

## Tests and E2E tests

Each order maps its three criteria to named regression cases and exact desktop and phone commands.
Run browser suites sequentially. Browser tests use synthetic normalized messages. Go tests prove native decoding.
Record counts and preview differences in the orders. No production replay.

## Risks and results

Guard link activation, small-screen overflow and private wire format drift.
Description rendering passed 39 unit and 8 browser checks. Three provider packages and the mock tests passed. Session E2E passed 11 cases plus one focused rerun after updating a stale history selector. Better diagnostics cannot restore upstream availability.
