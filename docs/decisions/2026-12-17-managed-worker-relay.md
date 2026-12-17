# ADR-2026-12-17-managed-worker-relay: Host-managed worker enrollment

**Status:** accepted
**Date:** 2026-12-17
**Area:** protocol

## Context

The [standalone relay decision](2026-12-17-registered-worker-relay.md)
requires separate ingress, an operator socket, manual secret transfer and
device IDs before an administrator can create a profile. The host already
owns authentication, workspace permissions, deployment and profile creation.

## Decision

Kandev owns the default management surface and relay lifetime. Ship the
existing provider with supported distributions and reuse its executor
identity. Expose worker traffic through an isolated route on the configured
HTTPS origin. Keep the local daemon opt-in. Use one enrollment authority
per installation. Preserve an explicitly configured external relay.

This supersedes the separate-process and dedicated-origin requirements
of the original decision for managed installations only. Standalone mode
retains its operator socket and separate origin.

## Consequences

The host must preserve device state and recover connections across restarts.
Provider upgrades cannot own the relay lifetime. Host release packaging
must include verified artifacts. A failed worker subsystem must leave the
rest of the application usable.

## Alternatives Considered

Shipping a wizard for the external relay leaves separate deployment and
credentials. A second native executor duplicates provider admission,
recovery and GitLab bindings. A plugin-owned listener ties connections to
plugin upgrades and adds ingress administration.
