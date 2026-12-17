---
status: draft
system: ui
requirements:
  - REQ-UI-TASK-DESCRIPTION-001
---

# Task description presentation

## Purpose and boundaries

UI renders the task service's description. Office owns its draft lifecycle.

## Requirement mapping

| Requirement | Design section |
| --- | --- |
| REQ-UI-TASK-DESCRIPTION-001 | [Control flow](#control-flow) |

## Components and responsibilities

Use the sanitized ReactMarkdown configuration from MarkdownComment for both readers.
Share its rendering path without enabling workspace identifier expansion for descriptions.
Use a block container in TaskThreadDetails. Scope soft breaks to descriptions where needed.
Keep wide tables and code locally scrollable and prose wrapping in the existing vertical scroller.

## Data and contracts

Pass the current description string to the renderer. Use trimming only for the existing empty check in read mode.

## Control flow

DescriptionReadView keeps click-to-edit on ordinary text. Keep a separate keyboard-accessible edit target
outside rendered content to avoid nesting interactive links in a button. Reuse localized edit copy.
Exclude selection, link and embedded control events from edit activation. Preserve empty activation.
TaskDescriptionEditable continues to initialize its textarea from source and use the existing mutation hook.

## Failure and recovery

Render incomplete syntax as text. Retain existing drafts and save error handling through conflicts.

## Persistence

No schema, API, trimming or synchronization change. Never save rendered HTML.

## Security

Retain sanitization and safe URL transformation. Disable raw HTML. Preserve existing permissions.

## Observability

Use existing save diagnostics. Keep description contents out of logs.

## Related decisions

No new architectural decision.
