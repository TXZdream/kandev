---
status: current
system: executors
requirements:
  - REQ-EXECUTORS-WORKER-001
  - REQ-EXECUTORS-WORKER-002
  - REQ-EXECUTORS-WORKER-003
  - REQ-EXECUTORS-WORKER-004
  - REQ-EXECUTORS-WORKER-005
  - REQ-EXECUTORS-WORKER-006
---

# Registered worker system design

## Purpose and boundaries

The monorepo module `plugins/worker` ships a Go provider,
relay and worker CLI. Use the [remote provider contract](remote-executor-plugins.md)
and [provider SDK](../../../../pluginsdk/proto/kandev/plugin/v1/plugin.proto).
Core owns admission, executors_running, task authorization, Git setup and
agentctl authentication. Executors own device placement and lifecycle, including
the settings experience. The following default runs on a single self-hosted
Linux amd64 server. Other hosts retain standalone support where available.

| Requirement | Design section |
| --- | --- |
| REQ-EXECUTORS-WORKER-001 | [Enrollment](#enrollment) |
| REQ-EXECUTORS-WORKER-002 | [Placement and transport](#placement-and-transport) |
| REQ-EXECUTORS-WORKER-003 | [Recovery](#recovery) |
| REQ-EXECUTORS-WORKER-004 | [Managed installation](#managed-installation) |
| REQ-EXECUTORS-WORKER-005 | [Pairing wizard](#pairing-wizard) |
| REQ-EXECUTORS-WORKER-006 | [Operations](#operations) |

## Managed installation

Ship a pinned provider archive, installer, Linux amd64 daemon and digest
manifest with the host. Verify against build-time trusted digests before
install or download. Use the existing plugin service and identity
`plugin:kandev-plugin-worker:worker`. Resolve mode durably before bootstrap.

| Observed state | Action |
| --- | --- |
| Fresh supported install | Show Workers. Provision the bundled provider and host relay on explicit setup. |
| Existing active provider without credentials | Offer Use built-in setup after checking compatible version and absence of prior bindings. Keep its installation ID. |
| External credential, existing profiles or unresolved resources | Preserve existing routing. Explain external management. Never replace a secret or silently claim a device. |
| Disabled, explicitly removed, incompatible or uncertain | Keep state. Offer explicit repair or enable after verifying ownership. Record opt-out across upgrades. |
| Missing HTTPS, auth, supported runtime or artifacts | Show the failed prerequisite and retry. Leave unrelated services available. |

Persist mode and installation ownership through the existing host store.
Reconcile once per installation under a durable uniqueness constraint. Use
normal upgrade, rollback, capability and secret policies. Never grant an
arbitrary sideload the managed credential by matching its ID alone. Verify
the approved package bytes and installation before provisioning or updating.
Preserve manual versions and require explicit replacement of unknown packages.

Expose a narrow public Go adapter in the worker module around
`plugins/worker/internal/relay`. Wire it from `internal/backendapp` in
supported builds. Keep plugin SDK and backend internals separate. The host
owns shutdown and the relay's private persistent directory, SQLite ledger
and exclusive writer lock. Refuse concurrent owners. Restore epochs and
pending operations before accepting connections. Start offline. A provider
restart leaves channels intact. Host restart follows the recovery rules below.
No new listener, public admin socket, external domain or background worker.

Use the configured canonical HTTPS public origin including nonstandard ports.
Reject untrusted forwarded origins and redirects. Verify public API, Git
broker and WebSocket readiness separately. Never infer the origin from a
browser Host header. Pin the installation before first read using Relay.Bind.
Generate the provider credential server-side using the plugin vault. Reuse
the existing provider protocol with a fixed managed path prefix selected by
the host. Keep the standalone origin format unchanged.

Mount explicit endpoints under `/api/worker-relay/v1` for enrollment,
device connect, authenticated provider control and typed GitLab requests.
Use a separate `/api/worker-relay/runtime/` lease base for agentctl traffic.
Preserve the prefix in HTTP and WS endpoint rewriting. Strip it exactly once
at ingress. Validate grants before proxying, reject traversal, browser
cookies as authority and browser device sockets. Strip spoofed routing
headers. Do not mount Relay.Admin or a catch-all proxy on the host root.
Apply protocol-specific body limits and timeouts without buffering upgrades.
The authenticated Workers API below never accepts device or provider credentials.

## Pairing wizard

Use `/settings/workers` beside Executors, searchable in Settings. Link from
Executors and the GitLab empty state. Reuse settings navigation, page chrome,
dialogs and existing profile ownership rules. Keep the entry visible before
provider installation. Check instance admin plus private workspace authority
on every management request, including inventory and polling. Reject
unauthenticated deployments for managed enrollment. Scope all object lookups
by installation and workspace. Protect mutations against cross-site requests.

Proposed resources under `/api/v1/workspaces/:workspaceID/workers`:

- GET inventory and readiness, GET device details, POST setup.
- POST invitations, GET invitation progress, POST cancel and POST approve.
- POST retry-profile, PATCH display name and POST revoke for a named device.

Select Linux or WSL2 and show prerequisites before creating an invitation.
Generate a ten-minute one-use pairing transaction with a non-authorizing
random correlation ID. Copy a single shell command carrying only that ID,
the pinned HTTPS origin and the expected installer digest. Use a bounded
download to a private temporary file, verify before running, reject redirects
and verify the daemon against the pinned manifest. Offer manual instructions
and a copy fallback. No unverified pipe into a shell. Avoid interpolating
user-controlled labels. Rate-limit and cap pending candidates per invitation.

Run as a dedicated unprivileged user. Check architecture, Git, Bubblewrap,
user namespaces, permissions, disk, port and TLS. Explain how to fix failures.
Offer a user service where systemd is available and a foreground fallback.
Explain WSL distribution shutdown and service prerequisites. Never change
Windows boot policy, install as root or overwrite a paired identity silently.

The daemon generates a local key and proves possession over WSS. Show the
same key fingerprint on the machine and in the wizard. An administrator
approves that exact candidate after comparing fingerprints. A copied command
alone cannot grant execution. Bind the signed challenge to installation,
workspace, invitation, candidate key, expiry and origin. Atomically verify
pending state, consume the invitation and persist the approved device.
Reject replay, expiry, cancellation and stale replacements. Reconnect with
the same key after lost delivery. Standalone invitation auth remains separate.

Use a unique persistent mapping from installation, workspace and device
to the managed profile ID. At approval, record the intended owner, display
name and pending state. Reconcile using a stable idempotency key through
the task service's existing profile validation and ownership checks. Commit
profile creation and mapping atomically in the host store. Recover a lost
response by reading the mapping. A failed save shows Retry without re-pairing.
Check revocation again before exposing the profile. Never recreate a
deliberately deleted profile automatically. Pre-fill the device name and
resolve collisions without matching devices by label. Keep private ownership
and single-workspace scope. Never widen use through the generic editor.

## Operations

Join relay state and authorized profile data on stable identity. Return
bounded device name, last contact, platform, version, compatibility,
allocation and cleanup state. Report available agent tools from an
allowlisted presence check without running arbitrary commands. Use existing
GitLab connection metadata and authorization for a redacted status and
settings link. Preserve PAT and local approval. Missing evidence means
unreported, never healthy. Do not collect repository contents, credentials,
environment variables or terminal output for inventory.

Refresh the visible page on focus and every 15 seconds. Poll a pending
invitation every two seconds until a terminal result or expiry. Cancel on
unmount and discard late responses after workspace changes. Preserve the last
successful list with a stale marker on failure. Recheck authority, epoch and
capacity on dispatch. Never rely on a green status indicator for admission.
Use existing task selectors and profiles. Reject unavailable selections
with reasons. Keep previously bound profiles addressable for cleanup.

Show the local workspace path, fresh home, shared host network and 120-second
disconnection grace period. Explain that process shutdown preserves edits and
requires local file cleanup. Rename changes only the label. Confirm revocation
with device name and active work impact. Persist denial before disconnection,
invalidate grants, block new work, and show cleanup pending until confirmed.
Keep revoked history and the existing signed absence procedure. Audit actor,
workspace, IDs, state changes and sanitized outcomes. Never log invitation
material, signed payloads, secrets or high-cardinality identifiers as metrics.

On desktop use a list and details panel with a step dialog. On phones use
stacked cards, full-screen steps and a confirmation sheet. Keep one scrolling
body, safe-area actions, keyboard navigation, focus return, announced status,
wrapped commands and touch targets of at least 44 px on coarse pointers.
Translate all copy including worker-specific descriptions. Keep generic
plugin fields for other providers. Expose raw IDs only in diagnostic details.

## Enrollment

For standalone mode start one relay per installation behind TLS with WebSocket upgrade support.
Its operator CLI uses a local owner-only Unix socket. Use a private single-user
workspace with all dispatchers trusted to execute code on the worker. The SDK
request context has no initiating user ID. A workspace binding cannot enforce
individual user ownership in a shared workspace.

1. Run `worker-relay invite --workspace <id>` on the relay host. Return a
   random 256-bit invitation once. Store its digest with a ten-minute expiry.
   Bind the relay to the first authenticated installation on reservation.
2. Run `kandev-worker register --server https://relay.example.org --name laptop`.
   Read the invitation from a hidden prompt or stdin. Generate an Ed25519 key
   locally and prove possession against a fresh server challenge. Atomically
   consume the invitation and bind the public key to a random device ID,
   installation and workspace. Lost enrollment response requires operator
   reconciliation against the list of paired devices before issuing a new invitation.
3. Run `kandev-worker run` as a dedicated unprivileged Linux x86-64 account
   (including WSL2). Persist identity in an owner-only directory outside task
   roots.
   Bubblewrap isolates the task in a new user, mount and PID namespace with
   read-only /usr, a fresh HOME and the session directory mounted at /workspace.
   The network namespace is shared. The supervisor holds an allocation lock
   outside the sandbox and owns the child lifetime. Missing Bubblewrap or
   unavailable user namespaces prevent execution.
4. Authenticate each outbound WSS connection at /v1/connect with a single-use
   challenge bound to origin, protocol version and device ID. Reject browser
   origins and incompatible versions. Persist a new connection epoch before
   replacing an old socket. Ping every 15 seconds, mark offline on Yamux keepalive failure
   and retry with bounded jitter. Restart begins offline.
5. Expose `worker-relay list` and `worker-relay revoke <id>`. Persist revocation
   before closing control and data streams. Invalidate grants, reject future
   allocation and require new enrollment for reuse. Preserve pending cleanup.

Use a local transactional SQLite database for relay device bindings, invitation
digests, epochs and operation receipts. Keep live channels in memory. Store
only redacted IDs, state transitions, last contact and error codes in diagnostics.

## Placement and transport

Declare a binary executor_provider v1 with key worker, secrets capability and
a scalar worker_id profile. In standalone mode use plugin settings for the operator-pinned HTTPS
relay origin and plugin vault for its credential. Bind the credential to that
origin and installation, reject redirects and read the origin and token from one secret setting.
Attach, inspect and resolve receive no profile secrets. Reopen the vault after
restart. Never accept a relay URL from a task, worker or resource descriptor.
Deployment requires worker access to the public API and Git broker.

ValidateExecutorProfile checks configuration without allocating. Resolve workspace through Host.Tasks().Get with the host-supplied task ID
when reserving or recovering an operation. Cross-check any populated workspace
field. Subsequent requests use persisted worker_id and workspace_id in the
resource descriptor and match the complete allocation identity in SQLite.
Reject missing authority. Keep worker selection in the host UI and retain
the existing task selector. Fail closed on admission or transport errors.

ProvisionExecutorEnvironment atomically reserves the single worker slot for
the operation ID and input digest. Bind it to the installation, workspace,
task, session, execution, environment and ownership generation. Allocate an
opaque handle and checkpoint it before bootstrap. Deliver the host-selected
ReadExecutorRuntimeArtifact stream with size and digest verification. Launch
only the verified helper with the supplied nonce and control port, loopback
binding, isolated task root and managed process group. Never pass secrets on
argv. Report terminal, files, Git and reattach only after readiness. Persist
a closed v1 descriptor with handle and worker ID. Keep credentials transient.

ResolveExecutorConnection returns the fixed relay HTTPS origin with a short
opaque grant in X-Kandev-Worker-Lease for HTTP and WebSocket. Bind each grant
to the allocation, epoch and requested port for 90 seconds. Strip the grant
at ingress, preserve core authentication and WebSocket subprotocols. Enforce
expiry on each new request or upgrade. Close existing streams on supersession,
revocation or cleanup. Reject unknown routes and arbitrary destinations.

Use Yamux over one authenticated outbound WSS connection. The relay
opens a stream per HTTP exchange, including WebSocket upgrades. A private
worker HTTP server handles control messages on these streams. The relay strips
external control headers and sets the grant-bound handle and port for data
requests. Closing the session invalidates all streams. Route
only the bootstrap control port and instance ports learned from successful
agentctl instance creation for this allocation. Verify process ownership before
each dial and after restart. Do not trust a port range or a client-provided URL.
Disable preview and embedded editor. Test normal HTTP, upgrade, cancellation,
flow control and reconnect against the real helper before advertising support.

## Recovery

Keep one durable operation receipt per allocation and a local worker journal
of its handle, input digest, generation, process identity, ports and directory.
Use atomic writes before spawn and an exclusive supervisor lock per handle.
Reconcile the lock, Bubblewrap child executable inode and listening sockets
through procfs after reconnect. Never infer ownership from a PID alone.
Identical retries return the same handle. Reject changed digests or stale
generations. RecoverExecutorOperation returns found, confirmed absent or
unknown. A pending reservation blocks a successor until reconciled.

InspectExecutorEnvironment reports unknown during partitions. Attach verifies
the recorded handle, expected runtime identity and live ownership before
resolving new leases. Preserve the host's normal agentctl handshake and
single-driver rules. Reconnect transport without replaying agent prompts.
Respect earlier host shutdown deadlines. Renew a 120-second execution lease
only while the relay confirms active authority. Enforce expiry independently
of the worker daemon through a detached local supervisor watching a heartbeat file. On expiry stop the owned
unit and retain edits for local recovery. Do not promise process survival.

DestroyExecutorEnvironment fences new streams and stops the exact owned unit.
Persist a tombstone before freeing capacity. An offline destroy remains
cleanup_pending. After revocation a local operator can stop the unit and export
a signed absence receipt through the worker CLI. Import via the relay admin
socket against the outstanding handle, generation and fresh challenge. This
does not restore device access. Require positive evidence before reporting
absence. Remove the staged helper after confirmed cleanup. Keep directories for explicit local retention management.

## Related decisions

- [Host-managed enrollment](../../../decisions/2026-12-17-managed-worker-relay.md)

- [Outbound worker transport](../../../decisions/2026-12-17-registered-worker-relay.md)
- [Remote executor plugin boundary](../../../decisions/2026-09-26-remote-executor-plugin-boundary.md)
