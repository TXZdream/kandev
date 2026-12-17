---
id: "01-picker"
title: "Show existing automations and explain incompatible choices"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-TASKS-COLUMN-AUTOMATIONS-001
system_design:
  - ../../specs/tasks/system-design/column-automations.md
acceptance_criteria:
  - AC-TASKS-COLUMN-AUTOMATIONS-001.4
  - AC-TASKS-COLUMN-AUTOMATIONS-001.5
  - AC-TASKS-COLUMN-AUTOMATIONS-001.6
  - AC-TASKS-COLUMN-AUTOMATIONS-001.7
---

# Existing automation picker

## Summary

Replace the hidden empty section with an explicit picker and safe reasons.

## In scope

Implement UI-01, the manual assistant link tool and confirmation card, localized copy for all supported locales, public guidance and the test matrix in the plan.

## Out of scope

Unconfirmed mutations, new launch paths, changing saved automation settings and deployment.

## Acceptance

- The opener survives an empty or failed read. Retry and save-first states are distinct.
- Every readable candidate appears once with accessible, actionable reasons for each blocker.
- One confirmed choice persists after reload. Cancel, stale context and duplicate clicks cause no extra writes or launches. Existing controls still work.

## ASCII UI preview

[Full preview](plan.md#ascii-ui-preview)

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

## Verification

Run in order using isolated mock data for browser tests.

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

## Files likely touched

- apps/backend/internal/mcp/{handlers,server,profile} and apps/web/components/assistant-holds

- apps/web/components/settings/column-settings.tsx and column-settings.test.tsx
- apps/web/components/settings/workflow-pipeline-editor-panels.tsx
- apps/web/hooks/domains/kanban/use-column-automations.ts
- apps/web/components/kanban/column-automation.test.tsx
- apps/web/src/locales/*/kanban.json
- apps/web/e2e/tests/workflow/workflow-settings.spec.ts and mobile-workflow-settings.spec.ts
- apps/backend/internal/automation/column_automation.go and column_automation_test.go if safe projection flags are required
- docs/public/tasks-and-workflows.md

## Dependencies

No preceding work order. Use the existing column actions from d76f26dd5d.

## Risks

Avoid exposing hidden destinations or treating credential redaction as eligibility. Recheck server decisions before reporting success.

## Parallelism

sequential

## Inputs

[Requirement 001](../../specs/tasks/requirements/column-automations.md) and [picker design](../../specs/tasks/system-design/column-automations.md#link-existing-automation).

## Results

Passed the focused MCP package, confirmation, frontend, type, documentation and race checks. The desktop and mobile browser cases each verified the empty opener, blocked destination, link, reload and unlink. No run was created.
