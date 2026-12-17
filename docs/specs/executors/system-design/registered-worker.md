---
status: draft
system: executors
requirements:
  - REQ-EXECUTORS-WORKER-001
  - REQ-EXECUTORS-WORKER-002
  - REQ-EXECUTORS-WORKER-003
---

# Registered worker system design

## Purpose and boundaries

The monorepo module `plugins/worker` ships a Go provider,
relay and worker CLI. Use the [remote provider contract](remote-executor-plugins.md)
and [provider SDK](../../../../pluginsdk/proto/kandev/plugin/v1/plugin.proto).
Core owns admission, executors_running, task authorization, Git setup and
agentctl authentication. No host API or database change is planned.

| Requirement | Design section |
| --- | --- |
| REQ-EXECUTORS-WORKER-001 | [Enrollment](#enrollment) |
| REQ-EXECUTORS-WORKER-002 | [Placement and transport](#placement-and-transport) |
| REQ-EXECUTORS-WORKER-003 | [Recovery](#recovery) |

## Enrollment

Start one relay per installation behind TLS with WebSocket upgrade support.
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
a scalar worker_id profile. Use plugin settings for the operator-pinned HTTPS
relay origin and plugin vault for its credential. Bind the credential to that
origin and installation, reject redirects and read the origin and token from one secret setting.
Attach, inspect and resolve receive no profile secrets. Reopen the vault after
restart. Never accept a relay URL from a task, worker or resource descriptor.
Deployment requires worker access to the public API and Git broker.

ValidateExecutorProfile checks configuration without allocating. Resolve workspace through Host.Tasks().Get with the host-supplied task ID
when reserving or recovering an operation. Cross-check any populated workspace
field. Subsequent requests use persisted worker_id and workspace_id in the
resource descriptor and match the complete allocation identity in SQLite.
Reject missing authority. Reuse the existing profile editor and task selector.
No new UI bundle. Fail closed on admission or transport errors.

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

- [Outbound worker transport](../../../decisions/2026-12-17-registered-worker-relay.md)
- [Remote executor plugin boundary](../../../decisions/2026-09-26-remote-executor-plugin-boundary.md)
