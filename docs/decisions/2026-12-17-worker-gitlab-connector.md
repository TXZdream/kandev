# ADR-2026-12-17-worker-gitlab-connector: GitLab access through a registered worker

**Status:** accepted
**Date:** 2026-12-17
**Area:** protocol

## Context

A private GitLab can be reachable only from the developer's network. Project
selection precedes executor allocation. Returning a credential to the cloud
would cross the deployment boundary even if the host immediately discarded it.

## Decision

Keep the built-in GitLab provider identity and one connection per workspace.
Add a worker connection method with a typed plugin operation independent of
task allocation. Bind it to an installed provider, device and locally approved
projects. Resolve GitLab secrets only on the worker. Handle Git pack transfer
inside the worker network. Permit push and MR creation separately, opt-in.

## Consequences

The backend, plugin SDK and worker module must agree on the extension.
The existing outbound channel can serve discovery with a busy worker.
Discovery and synchronization depend on device availability. The cloud still
sees selected metadata and ordinary task content. A trusted dispatcher can
execute code on the device and exercise its authorized project access.

## Alternatives Considered

- A VPN enables direct host access but extends network reachability to the cloud.
- A second repository provider would split GitLab repository, watch and MR identity.
- Returning a local PAT through ResolveGitCredential would disclose it to core.
- A general HTTP tunnel would give the control plane unnecessary network authority.

See [workspace ownership](0030-workspace-scoped-integration-settings.md),
[origin identity](2026-07-20-repository-provider-origin-identity.md) and
[worker transport](2026-12-17-registered-worker-relay.md).
