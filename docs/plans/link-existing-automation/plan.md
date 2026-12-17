---
created: 2026-12-18
status: done
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-001
system_design:
  - ../../specs/tasks/system-design/column-automations.md
legacy_specs: []
---

# Link an existing automation to a workflow step

## Overview

Make existing automations discoverable even when none can be linked.

## Scope

### In scope

Add an attended assistant confirmation for existing manual links using the same compatibility checks.

Step settings, compatibility explanations, explicit selection and existing link management.

### Out of scope

Automatic links through the assistant, implicit migration, permission changes and launch behavior.

## Technical approach

Extend the [step editor](../../specs/tasks/system-design/column-automations.md#link-existing-automation) based on d76f26dd5d. Share one candidate model and the existing trigger write path. Preserve unrelated workspace changes.

## ASCII UI preview

UI-01 Workflow step settings, AC-TASKS-COLUMN-AUTOMATIONS-001.4 through .7

~~~text
Before, no matching automation
  Entry actions
  Session settings

Desktop, saved step
  Column actions                   [+ Link existing automation]
  Start checks                              [Save] [Unlink]
  + Link existing automation to Integration ----------------+
  | ( ) Cut release                                         |
  | [-] Start checks    Already linked here                  |
  | [-] Deploy          Targets Ready. Select Ready instead. |
  | [-] Review          Turn off automatic retries.          |
  | Label [Cut release]    [ ] Run on entry                 |
  |                                      [Cancel] [Link]    |
  +---------------------------------------------------------+

Phone, bottom drawer
  Link to Integration                            [Close]
  ( ) Cut release
  [-] Deploy
      Targets Ready. Select Ready instead.
  Label [Cut release]
  [ ] Run on entry
  [Cancel]                                        [Link]

Assistant confirmation on desktop and phone
  Link existing automation
  Release checks / Release / Integration / Start checks
  Manual button only. No run starts.
  [Cancel] [Confirm]

Other states
  Save this step first.
  Loading automations...
  Could not load automations. [Retry]
  No automations in this workspace.
  No eligible choices. Review the reasons below.
~~~

Keep the opener visible on saved editable steps. Keep the title and actions reachable while the list and form scroll within the surface. Wrap reasons and long labels. Respect safe areas, keyboard insets, touch targets and focus return. Show the form after selection and disable Link until valid. Examples and spacing are illustrative. Verify UI-01 in both browser projects.

## Tests

Extend eligibility tests for each reason and mixed failures. Cover loading, retry, redaction, selection, duplicate submission, stale reads and zero writes on cancel. Retain server admission tests.

## E2E tests

Extend the workflow settings suites with shared fixtures. Exercise UI-01 on desktop and mobile using an empty step, all-blocked and mixed lists, link, reload, edit and unlink. Assert zero runs and unchanged automation destination. Compare the drawer with the preview at phone width.

## Work orders

- [x] [01 Existing automation picker](task-01-picker.md)

## Verification results

The focused Go, frontend, type and browser checks passed. Both browser projects linked and removed a manual action without creating a run.

~~~bash
(cd apps/backend && go test -trimpath -tags fts5 ./internal/mcp/handlers ./internal/mcp/server ./internal/mcp/profile -run 'AutomationHold|ConfigAutomation|Builtin|EffectClass|HandlerInventory')
(cd apps/backend && go test -trimpath -tags fts5 -race ./internal/automation -run ColumnAutomation -count=3)
(cd apps/web && pnpm exec vitest run components/kanban/column-automation.test.tsx components/settings/column-settings.test.tsx components/assistant-holds/confirmation-card.test.tsx)
(cd apps/web && pnpm run typecheck)
(cd apps/web && pnpm e2e:run --host --project chromium tests/workflow/workflow-settings.spec.ts -g "link existing automation")
(cd apps/web && pnpm e2e:run --host --no-build --project mobile-chrome tests/workflow/mobile-workflow-settings.spec.ts -g "link existing automation")
node scripts/validate-public-docs.mjs
python3 scripts/list-docs.py validate
python3 scripts/lint-spec-files.py --all
git diff --check
~~~

## Risks

A filtered list can misrepresent eligibility. Test against the service rules and fail closed on stale data.
