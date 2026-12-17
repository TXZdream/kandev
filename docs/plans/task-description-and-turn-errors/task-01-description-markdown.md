---
id: "01-description-markdown"
title: "Render task descriptions safely"
status: done
wave: 1
depends_on: []
plan: "plan.md"
requirements:
  - REQ-UI-TASK-DESCRIPTION-001
acceptance_criteria:
  - AC-UI-TASK-DESCRIPTION-001.1
  - AC-UI-TASK-DESCRIPTION-001.2
  - AC-UI-TASK-DESCRIPTION-001.3
system_design:
  - ../../specs/ui/system-design/task-description-markdown.md
---

# Render task descriptions safely

## Summary and files likely touched

Replace literal readers in task-thread/task-thread-details.tsx and task/simple/components/task-description-editable.tsx under apps/web/components.
Share task/simple/markdown-comment.tsx rendering with description-specific soft breaks if needed. Retain semantic links and selection, use a separate accessible edit action and preserve click on plain text.
Leave the textarea, optimistic changes, conflict handling and permissions intact.

## Out of scope

Rich text, API changes, broadening HTML support or changing comment behavior.

## Acceptance

1. Replace the literal AC-46 expectation in task-description-editable.test.tsx with a formatted read and source round trip (.1, .2).
2. Test unsafe links, selection and keyboard activation there (.3). Verify both views, cancel, save, reload and narrow overflow in the browser suites below (.1 through .3).

## ASCII UI preview

[Combined preview](plan.md#ascii-ui-preview)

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

## Verification

From the repository root, run the new regression first and repeat after implementation.

```bash
set -e
(cd apps/web && pnpm exec vitest run components/task/simple/components/task-description-editable.test.tsx && pnpm run typecheck)
(cd apps && pnpm --filter @kandev/web e2e:run --host -- --project=chromium --project=mobile-chrome 'tests/task-thread/(mobile-)?task-thread.spec.ts|tests/office/task-content-editing.spec.ts|tests/office/mobile-task-content-editing.spec.ts')
```

## Dependencies

None.

## Risks

Nested controls can activate the editor while following a link. Add mobile Office coverage if absent.

## Results

Implemented in TaskThreadDetails and DescriptionReadView using MarkdownComment.
The original UI failed all four formatted-description checks. The updated desktop and phone
build passed all eight tests across the four Playwright files above. The two Vitest suites
(task-description-editable and OfficeSimplePane) passed 39 tests. Keyboard activation, source
round trip, link isolation, narrow layout and cancel were covered. No preview discrepancy remained.

Used local Git 2.56.1 for fixture branch creation and rebuilt Vite assets before the
managed --no-build run. The host glibc cannot run tsrs. The repository TypeScript compiler
passed with pnpm exec tsc --noEmit and a temporary build info file. The rich output catalog,
i18n check and targeted Oxlint checks passed.
