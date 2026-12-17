# Registered Worker

Run one Kandev session on a paired Linux x86-64 device behind NAT. The Go module uses the local
[plugin SDK](../../pluginsdk) and builds separately from the backend. The cloud runs the provider
and relay. The worker opens one outbound WSS connection, verifies the host's agentctl artifact
and starts it inside Bubblewrap.

## Native sign-in

The managed relay supports native sign-in with the 0.4.0 device binary.
The provider package stays at 0.3.0. For an existing pairing, stop the idle
worker, replace only `~/.local/bin/kandev-worker` with the verified
`dist/kandev-worker` from the matching build and restart it as the same
user. Keep the device directory. See the [sign-in steps](../../docs/public/executors.md#sign-in-on-a-registered-worker).
The standalone relay does not offer this management API.

## Trust and requirements

Use a **private, trusted workspace**. Anyone who can dispatch tasks to that workspace can run code
on the worker. The relay terminates TLS and can read session traffic. The relay credential grants
execution authority. Keep the relay and Kandev under the same trusted administration.

Use a dedicated unprivileged Linux account on a dedicated machine or VM. The worker shares the
host network, including localhost and private networks. Bubblewrap isolates the filesystem and
PID namespace. It does not make arbitrary repositories safe. No per-user ACL, resource quotas,
preview, shared workspace or automatic failover is included.

Build on Linux amd64 with Go 1.26+, make, GCC and cgo. On the worker install Bubblewrap at
`/usr/bin/bwrap`, allow unprivileged user namespaces and use a merged `/usr` layout. Reserve
loopback port 8765 for agentctl. Install Git and the chosen agent CLI and dependencies in
`/usr/bin` or `/usr/local/bin`. The worker exposes `/usr` read-only and creates a fresh HOME.
Personal dotfiles, login state and tools installed under a personal home directory are unavailable.
Configure agent credentials through Kandev. Use managed task Git credentials for private repositories.
The worker needs outbound access to the relay, Kandev API, Git and agent providers.

## Built-in management

For the integrated path, build the Linux amd64 server with
`make -C apps/backend build-kandev`. Open **Settings > Workers** and follow
the [pairing guide](../../docs/public/executors.md#use-the-built-in-relay).
Only the server runs in the cloud. The installer runs on the chosen machine.
The following manual setup covers a separately operated relay.

## Build

From the repository root run `make -C plugins/worker`. Copy the three outputs from
`plugins/worker/dist/` to their destinations. The archive is unsigned and intended for local installation. For one portable bundle with
checksums, run `make -C plugins/worker bundle` and extract `dist/registered-worker-linux-amd64.tar.gz`.
Run `sha256sum -c SHA256SUMS` in the extraction directory.

| File | Destination |
| --- | --- |
| kandev-plugin-worker-0.3.0.tar.gz | Upload through Settings > Plugins |
| worker-relay | Linux cloud host behind an HTTPS reverse proxy |
| kandev-worker | Linux workstation or WSL2 Linux filesystem |

## Cloud setup

Set `KANDEV_GITHUB_CREDENTIAL_BROKER_PUBLIC_BASE_URL` to the public HTTPS origin of Kandev.
For a control-only instance set `KANDEV_DISABLED_EXECUTOR_TYPES=local,worktree,local_docker`
before starting the backend. Use an isolated installation for the first test.

Run the following on the relay host from a private, persistent directory. Replace the example
origin with a dedicated DNS name without a trailing slash. Run init once.

```sh
./worker-relay init --origin https://relay.example.org
./worker-relay serve
```

The relay listens on 127.0.0.1:9080. Forward the whole HTTPS origin to this listener.
For example, a Caddy site can use the following configuration.

```caddyfile
relay.example.org {
    reverse_proxy 127.0.0.1:9080
}
```

Allow WebSocket upgrades, long connections and request bodies up to 256 MiB for the helper.
Disable header and body logging. Keep the administration socket local and the relay data directory
private. Back up the SQLite database and credential together. Run only one relay per data directory.
Use the same working directory for all admin commands or pass `--dir` after each subcommand.

Install the archive and paste the complete contents of `relay-data/credential` into **Relay credential**
in the plugin settings. The file binds the HTTPS origin and token. First allocation binds the relay
to the plugin installation ID. Keep that installation while any allocation is outstanding.

## Pair a device

On the relay host issue a single-use invitation valid for ten minutes. Supply the workspace ID,
not its display name.

```sh
./worker-relay invite --workspace WORKSPACE_ID
```

Run the following under the unprivileged worker account. Enter the invitation at the hidden prompt.
For automated registration send it on standard input. Registration prints the stable device ID.

```sh
./kandev-worker register --server https://relay.example.org --name laptop
./kandev-worker run
```

Keep both services running. Run `./worker-relay list` to see the ID, key fingerprint, status
and last contact. In **Settings > Executors > Registered Worker** add a profile and paste
the ID into **Worker ID**. Select that profile in **New Task**. Registration alone does not create
a profile. An offline or busy device cannot accept another task.

## Connect a private GitLab

Use matching host, plugin, relay and worker builds from this checkout. Keep the
GitLab origin reachable from the worker over HTTPS with a trusted certificate.
The cloud host does not need a route to GitLab. The relay needs the installation
binding from a previous allocation. To bind before the first task, run
`./worker-relay bind INSTALLATION_ID` in the relay directory using the installed
plugin's installation ID. A different installation cannot replace that binding.

Under the worker account, create `~/.kandev-worker/gitlab.json` with mode 0600.

```json
{
  "origin": "https://gitlab.internal",
  "token_file": "gitlab.token",
  "projects": [
    { "path": "team/app", "push": false, "create_mr": false }
  ]
}
```

Store a dedicated GitLab access token in `~/.kandev-worker/gitlab.token` with
mode 0600. Grant only the necessary API and repository access. Keep the worker
directory private. Do not add this token to a profile, a task or a cloud secret.
Set `push` and `create_mr` independently for each project. Anyone who can run
code in an authorized task can exercise those permissions.

Run `./kandev-worker approve-gitlab` locally. This checks the account and pins
the project IDs. A changed policy requires fresh approval. In the workspace
GitLab settings choose **Registered worker**, select the profile, test the
connection and save. Repeat after approving a change. Use this same profile
and an approved HTTPS project in New Task. Keep the worker online for browsing
and Git operations. The bridge uses Git smart HTTP and supports neither SSH nor
Git LFS. Remove `gitlab.approved` on the worker to stop new authenticated
operations immediately, including those from existing tasks.

The GitLab token stays outside the task sandbox. Project names, branch names,
issue and merge request content, pipeline data, task output and diffs can
reach the cloud. GitLab links require access to the private network. A failed
merge request response can leave a local receipt. Check GitLab for an open
request before retrying. The worker refuses another write for an unresolved
receipt with the same project, branches and commit.

## Recovery and removal

The device identity is stored in `~/.kandev-worker/device.json`. Keep it private. Session files
remain in `~/.kandev-worker/<handle>/workspace`. Archive and clean up the task before removing
files. Capacity stays occupied until cleanup is confirmed. Retained files require local disk management.

After a disconnect the worker retries automatically. The local supervisor stops its helper when
renewals have been missing for 120 seconds. Reconnect before expiry to retain a live process.
An expired session's files remain on disk. A stopped runtime cannot resume from memory.

To permanently disconnect a device, run `./worker-relay revoke DEVICE_ID`. This closes access
immediately. If an allocation is still pending, obtain a challenge on the relay host and transfer
the file privately to the original worker. Run the second command there, then return the signed
receipt to the relay host and run the third command within ten minutes.

```sh
./worker-relay challenge DEVICE_ID > challenge.json
./kandev-worker confirm-stop < challenge.json > receipt.json
./worker-relay confirm < receipt.json
```

Retry cleanup in Kandev. The receipt cannot re-enable the device. If the original device key
is lost, cleanup remains unresolved. Enroll again with a new private state directory for a new identity.

## Verification

From the repository root, with the backend's agentctl and mock-agent binaries built, run

```sh
make -C plugins/worker test
make -C plugins/worker e2e
```

The integration harness loads the packaged plugin through gRPC with test host callbacks,
uses a temporary TLS relay and invokes the worker CLI. It tests the real helper and mock agent,
file creation, Git, shell, WebSocket upgrades, restarts, lease invalidation, expiry and cleanup.
It does not exercise browser task creation or a live model account.
