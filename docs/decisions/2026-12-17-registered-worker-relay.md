# ADR-2026-12-17-registered-worker-relay: Outbound worker transport

**Status:** accepted
**Date:** 2026-12-17
**Area:** protocol

## Context

A workstation behind NAT can reach a cloud service but cannot offer an inbound
agentctl endpoint. The [provider boundary](2026-09-26-remote-executor-plugin-boundary.md)
keeps HTTP and WebSocket dialing in core. A plugin webhook has a finite response
and the provider RPC carries a serializable lease.

## Decision

Use a dedicated remote executor plugin with a separately supervised relay and
an outbound worker daemon. Package all three from the monorepo module
`plugins/worker` and install only the provider through Kandev. Use Yamux
streams over one WSS connection to preserve HTTP upgrades without an extra
public socket for each stream. The relay terminates authenticated HTTPS and WSS
on an operator-controlled origin. The plugin produces ordinary provider leases.
Keep the relay independent of plugin restarts and outside the host process.

## Consequences

Existing clients can connect without SDK changes. The operator must run a
trusted relay with TLS, network access to Kandev and protected device state.
It sees session traffic. A workspace can run arbitrary code as the worker OS
account. Restrict the initial deployment to a private workspace and dedicated
account. Validate isolation and recovery before enabling real repositories.

## Alternatives Considered

- A native gateway could share one hostname and remove a deployment component,
  but would couple device identity and connection ownership to the host lifecycle.
- An embedded plugin listener would need public ingress and would tear down
  device connections during plugin upgrades.
- SSH over a private network covers direct execution but provides no enrollment
  or device revocation in this provider.
