# ADR-2026-12-10-user-parity-assistant-tools: User-parity assistant tools with journaled undo and irreversible-action holds

**Status:** proposed
**Date:** 2026-12-10
**Area:** backend

## Context

The configuration MCP package is `required` only on `SurfaceConfiguration`.
Quick chat and task sessions receive it as `available` and off by default, so
the same assistant can change a workflow from the configuration chat but not
from Home or a task. Users experience this as a permission dead end and as a
reason to navigate to settings.

The package was withheld from task sessions to contain prompt injection: task
agents read untrusted repository content. The requirement
[REQ-TASKS-COMMAND-CENTER-001](../specs/tasks/requirements/ai-native-command-center.md)
asks for the assistant to hold every capability the signed-in user holds, from
every entry point.

## Decision

Every conversational surface the user messages directly (quick chat, task
sessions, configuration) resolves the configuration package as `required`.
Authority is bounded at the tool handler by the acting user's own permissions,
identical to the HTTP API for the same mutation.

Containment moves from withholding tools to controlling effects:

- Reversible mutations apply immediately and are journaled with before and
  after snapshots. The user can undo them from the conversation or the
  workspace change history.
- Irreversible mutations (deletes without a restorer, merges, pushes,
  credential and executor changes, external messages) are held until the user
  confirms the exact stored arguments.
- Every tool declares an effect class at registration. A mutating tool with no
  restorer is classed irreversible.

## Consequences

The assistant behaves the same from every entry point, and settings stop
being the only place configuration can change. Untrusted repository text can
now steer a reversible configuration change; the user sees it as a receipt and
in the history and can undo it. Irreversible effects still require a human.

Undo coverage is bounded by registered restorers. Each new reversible resource
kind needs a snapshot reader and restorer.

## Alternatives considered

- Keep configuration tools out of task sessions: preserves the dead end the
  requirement removes.
- Confirm every write: safe, but turns routine edits into approval chores and
  was rejected by the user on 2026-12-10.
- Per-workspace strict mode: adds a configuration axis without a current need;
  can be added later on top of the effect classes.
