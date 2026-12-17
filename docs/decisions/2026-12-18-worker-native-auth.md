# ADR-2026-12-18-worker-native-auth: Worker-local agent sign-in

**Status:** accepted
**Date:** 2026-12-18
**Area:** protocol

## Context

[Managed workers](2026-12-17-managed-worker-relay.md) create a fresh sandbox
home for each allocation. [Remote credentials](2026-11-30-agent-remote-credential-architecture.md)
already distinguish executor authentication from managed credential delivery.
Worker sign-in must survive allocation disposal without sharing a personal home.

## Decision

Keep the profile-wide mode. A managed device owns a separate native identity
for each supported runtime under the private profile owner and workspace.
The provider CLI performs authorization and refresh on the device. Control
messages carry a constrained operation and sanitized progress. Only the intended
sandbox receives access to the matching local auth state. Enrollment, Git and
agent authentication remain separate.

## Consequences

Signing in once on a device enables later trusted tasks there. Code running
with the account can use it and may read credentials. Disclose this before
activation. Offline revocation cuts host access but cannot erase offline files.
A device replacement requires a new sign-in.

## Alternatives considered

Binding the personal home exposes unrelated identities. Cloud token replication
requires controller access to refresh credentials. A per-agent mode map would
diverge from the existing profile policy and complicate recovery.
