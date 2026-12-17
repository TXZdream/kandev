---
status: draft
system: integrations
requirements:
  - REQ-INTEGRATIONS-WORKER-GITLAB-001
  - REQ-INTEGRATIONS-WORKER-GITLAB-002
  - REQ-INTEGRATIONS-WORKER-GITLAB-003
---

# Worker GitLab connector design

## Purpose and boundaries

Extend the [native GitLab connection](gitlab-integration-01.md). The existing
[registered worker](../../executors/system-design/registered-worker.md) owns
device pairing, transport and execution. Its seven executor RPCs operate on
profiles and environments. They cannot authorize repository lookup before
a task exists. The [workspace registration flow](../../workspaces/system-design/remote-repository-registration.md)
continues to own saved repositories. All new names below are proposed.

| Requirement | Design sections |
| --- | --- |
| REQ-INTEGRATIONS-WORKER-GITLAB-001 | Local policy, binding and transport, presentation |
| REQ-INTEGRATIONS-WORKER-GITLAB-002 | Project selection, local Git |
| REQ-INTEGRATIONS-WORKER-GITLAB-003 | Collaboration, recovery, presentation |

## Local policy

One optional file under the private worker directory, outside all Bubblewrap
mounts, enables a connector. The following example contains no secret.

```json
{
  "origin": "https://gitlab.internal",
  "token_file": "gitlab.token",
  "projects": [
    {"path": "team/backend", "push": false, "create_mr": false}
  ]
}
```

Require owner-only files, regular files without symlinks and a token file
inside the private directory. Read the PAT in the daemon only. Support a
private CA from the worker trust store. Validate TLS and reject redirects,
userinfo, ambiguous path encodings, extra URLs, raw query fragments and
unrecognized operations. Limit the initial connector to HTTPS GitLab at an
origin root with optional port. Preserve direct GitLab HTTP and HTTPS modes.
Pin allowed projects by verified numeric GitLab ID and exact full path at
local approval. Fail on rename, transfer or path reuse until reapproved locally.
Do not list groups outside approved project ancestry. Use a dedicated service
identity with minimum permissions and GitLab protected branches.

Expose a local check command that validates the policy and prints sanitized
status. Persist a random policy revision on approval. Bind sessions to this
revision. Re-read local authority on requests, cancel active transfers on
withdrawal, and reject stale revisions after restart. Token rotation requires
a successful reprobe of the same account. Account changes require reapproval.
No configuration preserves existing Worker behavior.

## Binding and transport

Add an opt-in v1 worker GitLab capability to the provider manifest, SDK
and host dispatch in `internal/plugins`. Use a separate optional gRPC
method with request/response oneofs in `pluginsdk/proto/kandev/plugin/v1/plugin.proto`.
Regenerate bindings. Preserve the executor interface and v1 compatibility.
Unsupported hosts or plugins cannot select the new method. Version the
plugin manifest minimum host requirement at integration. Document the
extension and test manifest admission, lifecycle cancellation and version skew.

Use `internal/gitlab/service_config.go` for test, save and resolution.
Offer existing registered worker executor profiles to authorized settings users.
Derive device ID from the selected provider-owned profile on the server.
Resolve installation, workspace and actor rights again on every entry point,
including test, save, copy, scheduled work and task actions. Reject implicit
default workspaces and disable copying this method between workspaces.
The selected worker must already belong to the workspace. Before first
connector use, require an explicit relay operator binding to the installation
ID if executor admission has not established it. Do not let a read claim it.

Add `worker` to GitLab auth methods and persist a nullable non-secret binding
on `gitlab_configs` with profile ID, installation ID, device ID, local policy
revision and protocol version. Reuse host, username and connection revision.
Migrate SQLite and PostgreSQL additively. Update select, write, restore and
rollback paths. Save only a successful probe with an unchanged revision.
Preserve the old connection on error. Clear superseded secrets through the
existing workspace secret lifecycle after successful transitions. Invalidate
old bindings, caches and pending responses on disconnect or change. A changed
profile must be explicitly reselected. Direct methods retain their behavior.

A plugin call carries the verified installation, workspace, device, policy
and binding revisions, request ID, deadline, operation and bounded arguments.
Use the plugin's existing relay credential and a dedicated authenticated
POST /v1/gitlab. The relay checks installation, device membership, current
epoch and revocation before opening a Yamux stream to a private worker
handler. Isolate this route from the lease proxy and browser actions.
Use a separate stream from allocation control. Do not call reserve, issue an
agentctl lease or hold the worker startup mutex. Reject old channels without
connector support. Cancel on disconnect and propagate deadlines. Start with
a 15-second read timeout, 30 seconds for writes, 50 rows per page and a
1 MiB typed response limit. Bound per-device outstanding calls and give
interactive requests priority over polls.

Reject arbitrary URL, method, headers, shell text and file path fields.
Worker constructs REST paths and query parameters locally. Return typed
allowlisted fields and stable errors only. Validate results against the
requested project, origin, workspace and current revision before caching.
Log operation, opaque request ID, elapsed time and result class. Never log
bodies, token values, credential headers, discussions or Git payloads.

## Project selection

Use a worker-backed `gitlab.Client` resolved before any PAT, environment
or glab lookup. Implement account probe, project list/search, project lookup,
branch pages and exact ref verification. Keep unsupported methods explicitly
unavailable. Apply the connector to URL inspection, saved and unsaved branch
queries, refresh, default selection and task preparation. Follow
`internal/task/service/workspace_remote_provider.go` and
`service_remote_repositories.go`. Bypass direct host probes for a bound
GitLab origin before candidate fan-out. Preserve ambiguity rejection.
Only backend verification may set TrustedRemote. Keep provider gitlab, origin,
full subgroup path and verified project identity. Cache by binding revision,
workspace and project. Drop late results even when project names coincide.

## Local Git

Carry a host-derived project list, binding revision and policy revision in
the worker bootstrap extension. Check every attached repository and the
selected executor before enqueue, spawn and recovery. Reject mixed unsupported
sources and alternate executors. Do not clone on the backend. Keep
`ResolveGitLabExecutionCredentials` and the orchestrator's launch and resume
paths from resolving or injecting tokens, host credential helpers or managed
Git leases for this route. Never return the PAT through ResolveGitCredential.
Retain unrelated provider and direct policies.

Provide a worker-local Git smart HTTP bridge scoped to one live allocation.
Use a private Unix socket mounted only into its sandbox. Install a Git remote
helper there and use exact project URL rewrites for the verified HTTPS clone
URLs. Keep the canonical origin in Git config. The helper delegates pack
negotiation to Git's remote-http via a local ephemeral adapter with one-use
request authority. Keep credentials out of the task. Reject sibling path
prefixes, redirects, user-selected upstreams and any operation other than
Git service discovery, upload-pack and explicitly permitted receive-pack.
Stream packs directly between local processes and GitLab. Never route pack
data through the cloud. Enforce project, service and active handle at the
daemon, including during reconnect. A task can exercise its granted rights,
so this is suitable for trusted private workspaces only. Missing helpers
must fail preparation. No implicit switch to host Git, SSH or glab.

Use a local supervisor-owned bridge lifetime tied to the existing handle.
Close it on stop, revocation, stale authority or expiry. Revalidate on daemon
restart before restoring the same socket and handle. Preserve local edits.
Do not repeat push after an ambiguous result. Read the remote ref and compare
with the intended commit, then report uncertainty if it differs.

## Collaboration and recovery

Route issue and MR lists, detail, linkage lookups, source branch lookup,
MR status and pipeline summaries through the same client. Narrow existing
query filters to typed supported fields. Use existing task linkage and watch
deduplication. Preserve prior results and cursors on partial pages or failure.
Resume on the same binding. Health distinguishes offline, revoked, denied,
incompatible, authentication failure and transport failure. Expired credentials
must not silently select direct mode.

Route the explicit Create MR action through the allocation socket from
agentctl before the existing glab/token path. The workspace client uses
the same local connector through the typed plugin operation. Verify the
task, exact source project, source SHA, target branch and local permission.
Restrict to same-project MRs. Reuse an existing matching open MR. Persist
a local operation receipt keyed by binding, project and request identity
with a digest of the submitted fields before sending a mutation. Serialize
by project and branch pair. Reject conflicting replay. On uncertain delivery
look up the matching MR and return its canonical identity or an unresolved
result. Never automatically issue another create. Use existing association
and retry linkage independently. Unsupported provider mutations fail closed.

## Presentation

Extend `apps/web/components/gitlab/gitlab-settings.tsx` with a worker method
alongside direct methods. Use existing domain hooks, config APIs, settings
rows and status banner. Hide token entry, clear pending secret drafts on
method change and show verified origin, account and permissions read-only.
Save only a current successful test. Invalidate probes on workspace/profile
changes. Keep offline selections visible with retry. Disclose that metadata,
requested issue/MR content, chat, terminal output and diffs can reach cloud.
Use existing picker and task controls with a compatible executor selected
explicitly. Disable incompatible actions with reasons and enforce on server.
Reuse desktop popovers and a phone bottom drawer with focus restoration,
touch targets of at least 44 px, one scroll owner and safe-area padding.
Localize all statuses in all supported locales and announce asynchronous
results through one live region.

## Related decision

[Worker GitLab authority](../../../decisions/2026-12-17-worker-gitlab-connector.md).
