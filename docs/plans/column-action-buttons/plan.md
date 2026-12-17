---
created: 2026-12-17
status: done
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-002
system_design:
  - ../../specs/tasks/system-design/column-automations.md
legacy_specs: []
---

# Stable manual column actions

## Overview

Keep the action visible while task cards carry progress. Deliver one vertical change on top of commit 1482cfe0bf. The current shared checkout lacks the original feature. Integrate its branch before editing production files.

## Scope

### In scope

Manual column buttons, move hints, active operation checks, permission-safe navigation and confirmation.

### Out of scope

Automatic entry, historical status correction, deployment scripts and new workflow configuration.

## Technical approach

Follow [Control flow](../../specs/tasks/system-design/column-automations.md#control-flow) and [admission identity](../../decisions/2026-12-17-column-automation-admission.md). Change columnRunSQL and ActionRow together so a visible button also works for a previous terminal run. Keep the transactional claim.

## ASCII UI preview

UI-01 Manual action and click outcomes, AC-TASKS-COLUMN-AUTOMATIONS-002.1 through AC-TASKS-COLUMN-AUTOMATIONS-002.5

~~~text
Before   Integration (4)              Ready (2)
         [Cut release | Waiting]      [Release 1.1.4 | Waiting]

Desktop  Integration (4)              Ready (2)
         [ > Cut release ]            [ > Deploy ]
         + Candidate A                + Release 1.1.4 | Waiting

Phone    [Staging] [Integration 4] [Ready]
         [         > Cut release         ]
         + Candidate A

Dialog   Checking...
Ready    Integration / Cut release   [Cancel] [Confirm]
Active   Existing operation          [Cancel] [Open task]
Error    Cannot verify               [Cancel] [Retry check]
~~~

One primary button per manual link above the cards is required. Use the play icon and keep the name stable. Wrap long labels and stack dialog controls on phones. Wording is illustrative. Check both layouts in the browser cases below.

## Tests

- Extend apps/backend/internal/automation/column_automation_test.go TestColumnAutomationAdmission for .2, .4 and .5. Replace the obsolete unconditional waiting lock. Cover competing requests, an older active run, a pending launch, genuinely open waiting work and terminal waiting history.
- Extend apps/web/components/kanban/column-automation.test.tsx for .1 through .5. Assert stable button count and accessible name, card navigation, cancelled checks, denied access, stale responses and the move hint.

## E2E tests

Extend apps/web/e2e/helpers/column-automation.ts through tests/kanban/column-automation.spec.ts on chromium and tests/kanban/mobile-column-automation.spec.ts on mobile-chrome. For .1 through .5 check the two release columns after reload, click without launch, cancel, confirm once, open running work and start again after terminal waiting history. Exercise only isolated mock tasks.

## Work orders

- [x] [01 Fixed buttons and guarded launch](task-01-fixed-buttons.md)

## Verification results

The shared checkout includes the application and public documentation changes from 1482cfe0bf. The focused race suite passed three runs. All 14 frontend tests and four browser cases passed, including separate manual actions on desktop and phone. See the work order for details.

## Risks

A stale dialog may race another launch. Test the server guard independently of client state.
