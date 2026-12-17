---
status: draft
system: ui
created: 2026-12-17
owners:
  - kandev
---

# Task description Markdown

## Overview

UI owns how readers see the same task brief in Task Thread Details and Office Simple.
This replaces the literal display rule in [Office AC-46](../../office-task-content-editing/spec.md).

## Terminology

Source means the description string supplied by the task service.

## Requirements

### REQ-UI-TASK-DESCRIPTION-001: Read formatted descriptions and edit source

**Intent:** Readers can follow structured briefs without losing the author's source.

#### Acceptance criteria

- **AC-UI-TASK-DESCRIPTION-001.1:** Both views shall display headings, emphasis, lists, links, tables and fenced code on desktop and phone. Plain line breaks shall remain visible. Wide blocks shall stay within the viewport.
- **AC-UI-TASK-DESCRIPTION-001.2:** Office shall retain empty, edit, cancel, save and conflict behavior. Editing shall start from source. After a save or live update, reading shall reflect the current value. Task Thread remains read-only.
- **AC-UI-TASK-DESCRIPTION-001.3:** Keyboard and touch users shall be able to follow safe links and select text without starting an edit. Raw HTML and unsafe URLs shall never execute.

## Out of scope

Rich-text authoring, persistence changes and rendering in other surfaces.
