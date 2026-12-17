# ADR-2026-12-17-column-automation-admission: Identify column operations before publishing automation events

**Status:** accepted
**Date:** 2026-12-17
**Area:** workflow

## Context

Two coordinators can confirm the same column operation with different WebSocket request IDs. Publication precedes visible run history. The associated task may still need input after launch succeeds.

## Decision

The server admits one manual operation per displayed binding version. Automatic entry uses an immutable committed transition identity. Persist admission before publication and reconcile it to the existing run and task. Treat ambiguous dispatch as unresolved until reconciled.

## Consequences

Reload and competing clients share one operation identity. Recovery needs durable state and an explicit path for uncertain delivery. This does not promise exactly-once external deployment.

## Alternatives Considered

Button disabling protects only one browser. A concurrency cap cannot identify the same intent after a quick run ends. Inferring operations from card counts breaks under filtering and concurrent moves.
