---
status: current
system: agents
requirements:
  - REQ-AGENTS-WORKER-DISCOVERY-001
  - REQ-AGENTS-WORKER-DISCOVERY-002
  - REQ-AGENTS-WORKER-DISCOVERY-003
---

# Worker agent discovery system design

## Purpose and boundaries

Agents owns configured identity and selection. Keep the host-only evidence in
GET /api/v1/agents/discovery and /agents/available unchanged. The managed
[relay](../../../decisions/2026-12-17-managed-worker-relay.md) supplies device
inventory and [native login](../../../decisions/2026-12-18-worker-native-auth.md)
supplies scoped status. A tool report grants no authority.

## Requirement mapping

| Requirement | Design section |
| --- | --- |
| REQ-AGENTS-WORKER-DISCOVERY-001 | [Location projection](#location-projection) |
| REQ-AGENTS-WORKER-DISCOVERY-002 | [Profile reconciliation](#profile-reconciliation) |
| REQ-AGENTS-WORKER-DISCOVERY-003 | [Task admission](#task-admission) |

## Location projection

Use the authorized workspaces/:id/workers snapshot from workeradmin and the
existing agent registry. Normalize exact tokens from worker.report against
enabled adapters on the server. Project agent IDs on linked device rows.
Map codex to codex-acp, claude to claude-acp, agy to antigravity-acp and
gemini to gemini. For opencode use the enabled opencode-acp adapter only
where supported. Filter by runtime policy separately from detection. Ignore
unknown input and duplicate tokens. Keep the current 0.4.0 hello compatible.
A report describes tools at connection time. Explain reconnect after CLI changes.

Compose the host scan and worker snapshots independently in useAgentPageState.
Group by registry ID, then by executor profile ID. Use a workspace selector,
device name and short suffix. Keep install, update, local login and version
badges tied to host evidence. Worker-only profiles remain editable. Keep
the local install catalogue explicitly scoped to the host.

Reuse RuntimeRow and useWorkerNativeAuth with the exact saved executor
profile and canonical tool key. Read status only for eligible visible rows,
bound concurrency, avoid overlapping polls and stop on unmount. Render busy,
offline, checking, unavailable, upgrade or retry where applicable. Managed
rows link to credential settings. Hide native actions for unsupported tools.
Reuse the existing dialog and phone drawer. Keep actions reachable at 360 px,
restore focus and announce changes. Never publish a pending code to a general
catalogue. Key transient state by viewer, workspace, device, profile and agent.
Discard stale responses on selection change or disconnect. Clear private data
on access loss. Never log credentials, codes, paths or raw CLI output.

## Profile reconciliation

After successful enrollment linking, authenticated reconnect and startup
recovery, reconcile current authorized linked reports outside the relay lock.
Use existing workeradmin ownership, workspace and installation checks and
the standard agent-settings mutation policy. Retry with a fresh authorized
snapshot through an explicit admin action. GET requests remain read-only.
Only use registered defaults from agent/settings/controller. A device cannot
supply commands, models, names, permission flags or account data.

Share the initial profile creation logic with ProfileReconciler. Serialize
with host seeding per settings scope and agent, recheck existing and deleted
profiles inside the store mutation, and recover uniqueness races by rereading.
Use existing parent identity and order revisions. Avoid host capability probes
for device-only defaults. Skip disabled agents and deliberate deletions.
Persist only provider-neutral settings in existing agent tables. Keep device
access on the private executor. Never attach worker metadata to a global profile.
Do not delete profiles on disconnect. Publish the usual catalogue refresh and
merge by ID preserving siblings per [creation catalogue](../requirements/creation-catalogue.md).
Re-read on a new ready result, reconnect or retry. Keep failures isolated to
one agent with a sanitized reason.

## Task admission

Intersect the existing compatible profile set with the selected managed
device's supported agents before rendering New Task. Preserve permissions,
workflow locks, repository placement and managed credential checks. Keep a
locked incompatible choice blocked and identify its cause. Expose a link to
the matching sign-in row. Invalidate cached readiness on device changes.

At dispatch recheck the authoritative profile, owner, workspace, binding,
live report and adapter compatibility. For native launches reuse PrepareNative
and its generation-bound proof. The CLI alone cannot prove availability of
the ACP adapter. Validate the actual launch command inside the worker sandbox,
including Node and package runner requirements where applicable. Surface a
missing runtime separately from expired credentials. Preserve explicit host
and other executor eligibility rules. Never infer local capability from a
saved profile. Exercise a real managed relay and sandbox with a deterministic
ACP fixture that proves the device executed the prompt without live credentials.
