---
status: active
system: agents
created: 2026-12-18
owners:
  - kandev
---

# Worker agent discovery requirements

## Overview

An operator with a controller-only installation can find a signed-in agent
on a paired device and use it from New Task. Agents owns the configured
identity and profile catalogue. [Worker authentication](../../executors/requirements/worker-native-auth.md)
owns the account on each device.

## Terminology

A location is the management host or one authorized managed worker.
A detected tool is an installed CLI. A selectable profile also needs a
supported runtime and must satisfy the selected executor's access policy.

## Requirements

### REQ-AGENTS-WORKER-DISCOVERY-001: Location and sign-in

#### Acceptance criteria

- **AC-AGENTS-WORKER-DISCOVERY-001.1:** On opening or refreshing Settings > Agents, the owner shall see each recognized agent once with separate locations for the host and every linked worker in the selected workspace. A host detection failure shall leave worker discovery usable.
- **AC-AGENTS-WORKER-DISCOVERY-001.2:** Each location shall show its own connectivity and credential source. A native worker shall show its own sign-in state and allow inline login, cancellation and retry. Managed credentials shall remain unchanged until explicitly edited.
- **AC-AGENTS-WORKER-DISCOVERY-001.3:** On desktop and phone, the owner shall be able to switch workspaces, retry failed discovery and operate login with keyboard or touch. A scope change or revocation shall clear affected private rows and pending codes. Offline devices shall lose launch and login actions.

### REQ-AGENTS-WORKER-DISCOVERY-002: Automatic profile availability

#### Acceptance criteria

- **AC-AGENTS-WORKER-DISCOVERY-002.1:** When a supported agent is first detected on an authorized online worker, the operator shall receive a default agent profile without host installation or a prior Settings visit. Already paired devices shall participate on upgrade. A completed login shall make the profile usable in the same browser without a page reload.
- **AC-AGENTS-WORKER-DISCOVERY-002.2:** Simultaneous reports, reconnects and restarts shall preserve one initial profile per configured agent in its settings scope. Existing profiles, edits, disabled states and deliberate deletions shall survive. A failed creation shall offer retry and leave unrelated profiles intact.

### REQ-AGENTS-WORKER-DISCOVERY-003: Execution on the chosen worker

#### Acceptance criteria

- **AC-AGENTS-WORKER-DISCOVERY-003.1:** Selecting a managed worker in New Task shall restrict choices to its supported agents. A signed-out user shall see how to sign in. Changing devices shall invalidate incompatible choices without silently changing the execution location.
- **AC-AGENTS-WORKER-DISCOVERY-003.2:** With Codex absent on the host and ready on a compatible WSL worker, a task shall run on that worker. If authorization, tool support or readiness disappears before launch, execution shall stop with a recovery action and shall never fall back to another account or host.
- **AC-AGENTS-WORKER-DISCOVERY-003.3:** A worker-only detection shall confer no local execution, installation or update authority. Unauthorized users shall learn no private locations or account state. Existing host, external relay and unrelated executor behavior shall remain intact.

## Out of scope

Remote CLI installation, credential transfer, cross-workspace discovery,
automatic executor selection and changing the saved authentication mode.
