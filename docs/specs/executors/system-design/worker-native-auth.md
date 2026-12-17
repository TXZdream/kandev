---
status: draft
system: executors
requirements:
  - REQ-EXECUTORS-WORKER-AUTH-001
  - REQ-EXECUTORS-WORKER-AUTH-002
  - REQ-EXECUTORS-WORKER-AUTH-003
---

# Worker native authentication system design

## Purpose and boundaries

Extend the [managed relay](registered-worker.md) for a login whose lifetime
exceeds a task. Follow the [local identity decision](../../../decisions/2026-12-18-worker-native-auth.md)
and [agent credential policy](remote-agent-credentials.md). Preserve the
[Antigravity runtime contract](../../agents/requirements/antigravity-acp-agent.md)
for local sign-in. Worker login uses the installed device runtime only.

## Requirement mapping

| Requirement | Design |
| --- | --- |
| REQ-EXECUTORS-WORKER-AUTH-001 | [Profile and launch](#profile-and-launch) |
| REQ-EXECUTORS-WORKER-AUTH-002 | [Control and interaction](#control-and-interaction) |
| REQ-EXECUTORS-WORKER-AUTH-003 | [Local identity](#local-identity) |

## Profile and launch

Add the existing scalar `auth_mode` to host-owned keys in task/service for
verified managed worker profiles only. Validate with executors/authmode.
Prevent arbitrary plugin config from claiming this capability. Preserve
omission, explicit managed mode and legacy profiles. Serialize only on edit
through plugin-executor-credentials.ts. Store no login secrets in profile data.
Require a saved native choice before starting login. Preserve dormant managed
selections. Reject incompatible active proxy or agent credential overrides
with an actionable conflict before saving or launching.

Use the same resolved policy in task admission, agent/runtime/lifecycle,
provisioning and recovery. Carry a versioned, host-derived descriptor with
runtime ID, variant, binding and identity generation through the worker
provider bootstrap and wire.Request. Pin it in the operation ledger and
execution metadata. Validate capability, scope and readiness again on the
worker immediately before launch. Reject missing or stripped descriptors for
native requests, including provider downgrade. Existing managed messages keep
their original shape. Use the existing executor suppression policy before
credential resolution, file transfer, setup scripts and environment assembly.
Retain agentctl transport authentication and independent Git authorization.

## Control and interaction

Use internal/workeradmin under the existing workspace workers route. POST
typed actions for status, start, poll, cancel and logout. Reuse authenticated
browser, instance, private reader, owner and admin checks and the mutation
header. Resolve the profile and paired device server-side on every request.
Use the shared origin policy. Responses use no-store. Reject free-form
commands, paths, callback targets and arbitrary terminal input.

Extend the existing outbound WSS channel with a negotiated native-auth
capability and bounded typed streams. Authenticate the capability report.
Coordinate login and allocation under the same device reservation. Reject
racing starts, logout or account changes while busy. Bind attempt ID and
idempotency key to installation, workspace, owner, device, profile, runtime
and connection epoch. A reconnect requires a fresh status check. Cancel on
expiry, supersession, revoked authority or disconnect. Never replay a login
after restart. Reconcile from the live worker after page reload.

A worker adapter runs a fixed installed command with a clean environment,
private home and no repository. Probe the selected runtime and variant.
Use the CLI's provider flow for Antigravity CLI, its advertised personal
OAuth flow for supported standalone ACP, Codex device login, Claude CLI
login and Gemini interactive sign-in. Validate each adapter with the actual
launch path. Require a verified capability for the installed version.
For terminal-only interactions provide a worker-local CLI continuation for
the same attempt, including user-service deployments. Keep raw prompts local.

Return only enumerated states and short-lived provider-approved user
instructions. For device grants allow an approved HTTPS verification URL
and user-facing code only to the initiating owner. Keep them in memory,
exclude request bodies and links from telemetry, and clear on end.
For loopback, open consent on the worker or direct the user to its local
terminal. Never send a phone browser to its own localhost. Check WSL2
callback reachability and show local recovery instructions on failure.
A fresh authenticated probe in the same identity determines readiness.
A zero exit code alone is insufficient. Report bounded reason codes.

In the existing profile editor render the mode above agent rows. Keep native
rows visible when remote-auth-section would hide managed controls. Link
from Workers and failed task admission. Reuse the login dialog interaction
pattern with worker-scoped calls. On phones show one focused drawer with a
fixed action footer, safe-area padding and one scroll region. Fence stale
responses on selection, account, mode or permission changes.

## Local identity

Keep worker-owned directories outside allocation roots, keyed by the full
binding plus runtime variant. Use private permissions and fixed path mappings.
Reject symlinks and path escapes. Preserve the fresh Bubblewrap HOME. Expose
only adapter-approved auth state to the matching native runtime, with scoped
refresh writes. Never bind the entire personal home, another agent's state,
workspace startup files or arbitrary user paths. Treat code in the authorized
sandbox as trusted with that identity. Reject unsupported keyring or storage
layouts. Do not change an active session's native files.

Serialize login changes. Stage reauthentication separately and promote only
after a matching probe. Preserve the prior valid generation on cancellation.
Pin generations across resume and reject replacement or stale access.
Logout disables reuse first, stops outstanding login work, clears only the
selected local identity and verifies absence. Explain any provider-side
revocation still required. Apply existing disconnect grace to active work.
Fence revoked devices and provide local cleanup instructions for offline
state. Log operation, outcome and duration only.
