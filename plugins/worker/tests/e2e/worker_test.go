package e2e

import (
	"context"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/hashicorp/go-hclog"
	hc "github.com/hashicorp/go-plugin"
	"github.com/kdlbs/kandev/plugins/worker/internal/relay"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	"github.com/kdlbs/kandev/plugins/worker/managed"

	sdk "github.com/kdlbs/kandev/pluginsdk"
)

type host struct {
	sdk.Host
	sdk.ExecutorProviderHostAPI
	credential string
	resource   *sdk.ExecutorResourceDescriptor
}

type reader struct{ sdk.TaskReader }

func (reader) Get(context.Context, string) (*sdk.Task, error) {
	return &sdk.Task{ID: "task", WorkspaceID: "workspace"}, nil
}

func (h *host) Tasks() sdk.TaskReader { return reader{} }
func (h *host) GetConfig(context.Context) (map[string]any, error) {
	return map[string]any{"credential": h.credential}, nil
}

func (h *host) ExecutorProvider() sdk.ExecutorProviderHostAPI { return h }
func (h *host) CheckpointExecutorResource(_ context.Context, q *sdk.CheckpointExecutorResourceRequest) (*sdk.CheckpointExecutorResourceResponse, error) {
	h.resource = q.Resource
	return &sdk.CheckpointExecutorResourceResponse{Accepted: true}, nil
}

func (h *host) ReadExecutorRuntimeArtifact(_ context.Context, _ *sdk.ReadExecutorRuntimeArtifactRequest, send func(*sdk.ExecutorRuntimeArtifactChunk) error) error {
	b, e := os.ReadFile("../../../../apps/backend/bin/agentctl")
	if e != nil {
		return e
	}
	digest := wire.Sum(b)
	for off, i := 0, 0; off < len(b); i++ {
		end := min(off+sdk.MaxExecutorRuntimeArtifactChunkBytes, len(b))
		if e := send(&sdk.ExecutorRuntimeArtifactChunk{ArtifactId: "agentctl", Version: "sha256:" + digest, ChunkIndex: uint32(i), Data: b[off:end], TotalSizeBytes: uint64(len(b)), Sha256: digest, Final: end == len(b)}); e != nil {
			return e
		}
		off = end
	}
	return nil
}

func TestRegisteredWorker(t *testing.T) {
	if os.Getenv("KANDEV_WORKER_E2E") != "1" {
		t.Skip("set KANDEV_WORKER_E2E=1 after building worker and agentctl")
	}
	t.Run("standalone", func(t *testing.T) { exerciseWorker(t, "", "") })
	t.Run("managed", func(t *testing.T) { exerciseWorker(t, managed.Prefix, managed.Prefix+"/runtime") })
}
func exerciseWorker(t *testing.T, prefix, runtimePrefix string) {
	check := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	cloud := t.TempDir()
	r, e := relay.Open(cloud)
	check(e)
	defer func() { r.Close() }()
	var current atomic.Pointer[relay.Relay]
	current.Store(r)
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if prefix != "" {
			(&managed.Server{Relay: current.Load()}).ServeHTTP(w, q)
			return
		}
		current.Load().ServeHTTP(w, q)
	}))
	defer srv.Close()
	key := wire.Random()
	check(r.Configure(srv.URL+prefix, key))
	dialer := &websocket.Dialer{TLSClientConfig: srv.Client().Transport.(*http.Transport).TLSClientConfig}
	dir := t.TempDir()
	if prefix != "" {
		check(os.WriteFile(filepath.Join(dir, "codex"), []byte("#!/bin/sh\nif [ \"$2\" = status ];then test -e \"$HOME/.codex/proof\";else touch \"$HOME/.codex/proof\";fi\n"), 0700))
		t.Setenv("PATH", dir+":"+os.Getenv("PATH"))
	}
	exe, e := filepath.Abs("../../dist/kandev-worker")
	check(e)
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Minute)
	defer cancel()

	ca := filepath.Join(dir, "ca.pem")
	check(os.WriteFile(ca, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: srv.Certificate().Raw}), 0600))
	cli := func(args ...string) *exec.Cmd {
		cmd := exec.CommandContext(ctx, exe, args...)
		cmd.Env = append(os.Environ(), "SSL_CERT_FILE="+ca)
		cmd.Stderr = os.Stderr
		return cmd
	}
	var id string
	if prefix == "" {
		tok, e := r.Invite("workspace")
		check(e)
		register := cli("register", "--dir", dir, "--server", srv.URL, "--name", "laptop")
		register.Stdin = strings.NewReader(tok + "\n")
		result, e := register.Output()
		check(e)
		id = strings.TrimSpace(string(result))
	} else {
		tok, e := r.Invitation("workspace", "admin")
		check(e)
		register := cli("pair", "--dir", dir, "--server", srv.URL, "--name", "laptop", "--pairing", tok.ID)
		check(register.Start())
		for ctx.Err() == nil {
			pending, e := r.Pending("workspace", "admin")
			check(e)
			if pending != nil && pending.Fingerprint != "" {
				id, e = r.Approve("workspace", "admin", tok.ID, pending.Fingerprint)
				check(e)
				break
			}
			time.Sleep(time.Millisecond * 30)
		}
		check(register.Wait())
	}
	connect := func() func() {
		cmd := cli("run", "--dir", dir)
		check(cmd.Start())
		done := make(chan error, 1)
		go func() { done <- cmd.Wait() }()
		for {
			w := httptest.NewRecorder()
			r.Admin(w, httptest.NewRequest("POST", "/list", nil))
			if strings.Contains(w.Body.String(), "online") || strings.Contains(w.Body.String(), "busy") {
				break
			}
			select {
			case e := <-done:
				t.Fatal(e)
			case <-time.After(10 * time.Millisecond):
			}
		}
		return func() { check(cmd.Process.Signal(os.Interrupt)); check(<-done) }
	}
	gitlab := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if q.Header.Get("PRIVATE-TOKEN") != "synthetic-private-pat" {
			w.WriteHeader(403)
			return
		}
		switch q.URL.Path {
		case "/api/v4/user":
			io.WriteString(w, `{"username":"worker","id":5}`)
		case "/api/v4/projects/team/app":
			io.WriteString(w, `{"id":4,"path_with_namespace":"team/app","default_branch":"main"}`)
		case "/api/v4/projects/4/repository/branches":
			io.WriteString(w, `[{"name":"main"}]`)
		default:
			w.WriteHeader(404)
		}
	}))
	defer gitlab.Close()
	check(os.WriteFile(dir+"/gitlab.json", []byte(`{"origin":"`+gitlab.URL+`","token_file":"token","projects":[{"path":"team/app"}]}`), 0600))
	check(os.WriteFile(dir+"/token", []byte("synthetic-private-pat"), 0600))
	check(cli("approve-gitlab", "--dir", dir).Run())
	check(r.Bind("installation"))
	disconnect := connect()
	h := &host{credential: srv.URL + prefix + "#" + key}
	check(exec.Command("tar", "xzf", "../../dist/kandev-plugin-worker-0.3.0.tar.gz", "-C", dir, "server/plugin-linux-amd64").Run())
	start := func() (*hc.Client, *sdk.RemotePlugin) {
		cmd := exec.Command(filepath.Join(dir, "server/plugin-linux-amd64"))
		cmd.Env = append(os.Environ(), "SSL_CERT_FILE="+ca)
		client := hc.NewClient(&hc.ClientConfig{HandshakeConfig: sdk.Handshake, Plugins: map[string]hc.Plugin{sdk.PluginMapKey: &sdk.GRPCPlugin{Host: h}}, AllowedProtocols: []hc.Protocol{hc.ProtocolGRPC}, AutoMTLS: true, Cmd: cmd, Logger: hclog.NewNullLogger()})
		t.Cleanup(client.Kill)
		rpc, e := client.Client()
		check(e)
		raw, e := rpc.Dispense(sdk.PluginMapKey)
		check(e)
		remote := raw.(*sdk.RemotePlugin)
		for range 100 {
			if _, e = remote.ValidateExecutorProfile(ctx, &sdk.ValidateExecutorProfileRequest{Profile: &sdk.ExecutorProfileSnapshot{ProfileId: wire.ProfileID(id), Config: map[string]string{"worker_id": id}}}); e == nil {
				return client, remote
			}
			time.Sleep(20 * time.Millisecond)
		}
		t.Fatal(e)
		return nil, nil
	}
	client, p := start()
	probe := &sdk.WorkerGitLabRequest{Device: id, Workspace: "workspace", Installation: "installation", Operation: "probe"}
	out, err := p.WorkerGitLab(ctx, probe)
	check(err)
	if out.Error != "" || out.Revision == "" || out.Username != "worker" {
		t.Fatal("registration probe", out.Error)
	}
	probe.Revision = out.Revision
	probe.Operation = "branches"
	probe.Project = "team/app"
	c := &sdk.ExecutorProviderRequestContext{ProviderKey: "worker", ContractVersion: 1, InstallationId: "installation", TaskId: "task", SessionId: "session", OperationId: "op", ExecutionId: "exec", InputDigest: "digest", EnvironmentId: "env", EnvironmentGeneration: 1}
	listener, e := net.Listen("tcp", "127.0.0.1:0")
	check(e)
	port := listener.Addr().(*net.TCPAddr).Port
	listener.Close()
	nonce := wire.Random()
	profile := &sdk.ExecutorProfileSnapshot{ProfileId: wire.ProfileID(id), Config: map[string]string{"worker_id": id}}
	defer func() {
		if h.resource != nil {
			p.DestroyExecutorEnvironment(ctx, &sdk.DestroyExecutorEnvironmentRequest{Context: c, Resource: h.resource, CleanupClaim: "claim"})
		}
	}()
	if prefix != "" {
		check(r.Linked("workspace", "admin", id))
		auth := wire.Auth{Agent: "codex", Action: "login", Attempt: wire.Random()}
		state, err := r.Auth(ctx, "installation", "workspace", "admin", id, auth)
		check(err)
		if state.State != "waiting" {
			t.Fatal(state.State)
		}
		check(cli("login", "--dir", dir, "--attempt", auth.Attempt).Run())
		auth.Action = "status"
		state, err = r.Auth(ctx, "installation", "workspace", "admin", id, auth)
		check(err)
		if state.State != "ready" {
			t.Fatal(state.State)
		}
		check(r.PrepareNative(ctx, "workspace", "admin", relay.NativeLaunch{Installation: "installation", Device: id, Profile: wire.ProfileID(id), Operation: "op", Agent: "codex-acp", Session: "session", Digest: "digest"}))
	}
	_, e = p.ProvisionExecutorEnvironment(ctx, &sdk.ProvisionExecutorEnvironmentRequest{Context: c, Profile: profile, BootstrapJson: fmt.Sprintf(`{"runtime_port":%d,"nonce":"%s","artifact_id":"agentctl","execution_id":"exec","worker_gitlab":{"origin":"%s","revision":"%s","projects":["team/app"]}}`, port, nonce, gitlab.URL, out.Revision)})
	if e != nil && h.resource != nil {
		b, _ := os.ReadFile(filepath.Join(dir, h.resource.ResourceHandle, "info"))
		t.Log("bootstrap info", string(b))
	}
	check(e)
	resolve := func(n int) (string, error) {
		a, e := p.ResolveExecutorConnection(ctx, &sdk.ResolveExecutorConnectionRequest{Context: c, Resource: h.resource, Purpose: "agentctl", RuntimePort: uint32(n)})
		if e != nil {
			return "", e
		}
		if a.Lease.BaseUrl != srv.URL+runtimePrefix {
			t.Fatal("invalid runtime base")
		}
		return a.Lease.HttpHeaders[wire.Lease], nil
	}
	grant, e := resolve(port)
	check(e)
	if _, e = resolve(1); e == nil {
		t.Fatal("unrelated port")
	}
	var token, instance string
	request := func(path, body string, code int) []byte {
		method := "GET"
		if body != "" {
			method = "POST"
		}
		q, e := http.NewRequestWithContext(ctx, method, srv.URL+runtimePrefix+path, strings.NewReader(body))
		check(e)
		q.Header.Set(wire.Lease, grant)
		q.Header.Set("Content-Type", "application/json")
		if token != "" {
			q.Header.Set("Authorization", "Bearer "+token)
		}
		if instance != "" {
			q.Header.Set("X-Instance-ID", instance)
		}
		resp, e := srv.Client().Do(q)
		check(e)
		defer resp.Body.Close()
		b, e := io.ReadAll(resp.Body)
		check(e)
		if resp.StatusCode != code {
			t.Fatalf("%s status %d: %.200s", path, resp.StatusCode, b)
		}
		return b
	}
	var auth struct{ Token string }
	check(json.Unmarshal(request("/auth/handshake", `{"nonce":"`+nonce+`"}`, 200), &auth))
	token = auth.Token
	workspace := filepath.Join(dir, h.resource.ResourceHandle, "workspace")
	check(exec.Command("cp", "../../../../apps/backend/bin/mock-agent", filepath.Join(workspace, "mock-agent")).Run())
	if prefix != "" {
		check(os.Rename(filepath.Join(workspace, "mock-agent"), filepath.Join(workspace, "adapter")))
		check(os.WriteFile(filepath.Join(workspace, "mock-agent"), []byte("#!/bin/sh\nset -eu\ntest -e \"$HOME/.codex/proof\"\ncommand -v codex >/workspace/worker-marker\nexec /workspace/adapter \"$@\"\n"), 0700))
	}
	var created struct {
		ID   string
		Port int
	}
	check(json.Unmarshal(request("/api/v1/instances", `{"workspace_path":"/workspace","agent_command":"/workspace/mock-agent","agent_type":"mock-agent","auto_start":true,"protocol":"acp"}`, 201), &created))
	instance = created.ID
	grant, e = resolve(created.Port)
	check(e)
	request("/health", "", 200)
	if prefix != "" {
		request("/api/v1/start", "{}", 200)
		state, err := r.Auth(ctx, "installation", "workspace", "admin", id, wire.Auth{Agent: "codex", Action: "logout"})
		check(err)
		if state.State != "busy" {
			t.Fatal("logout while busy", state.State)
		}
	}
	branches, err := p.WorkerGitLab(ctx, probe)
	check(err)
	if string(branches.Data) != `[{"name":"main"}]` {
		t.Fatal("busy worker read", branches.Error)
	}
	request("/api/v1/shell/start", "{}", 200)
	request("/api/v1/workspace/file/create", `{"path":"proof.txt"}`, 200)

	if _, e := os.Stat(filepath.Join(workspace, "proof.txt")); e != nil {
		t.Fatal(e)
	}
	check(exec.Command("git", "init", "-q", workspace).Run())
	request("/api/v1/git/status?fresh=true", "", 200)
	headers := http.Header{}
	headers.Set(wire.Lease, grant)
	headers.Set("Authorization", "Bearer "+token)
	headers.Set("X-Instance-ID", instance)
	ws, _, e := dialer.DialContext(ctx, "wss"+srv.URL[5:]+runtimePrefix+"/api/v1/workspace/stream", headers)
	check(e)
	ws.Close()
	ws, _, e = dialer.DialContext(ctx, "wss"+srv.URL[5:]+runtimePrefix+"/api/v1/agent/stream?stage=1", headers)
	check(e)
	if prefix != "" {
		exercisePrompt(t, ws, workspace)
	}
	ws.Close()
	disconnect()
	for {
		w := httptest.NewRecorder()
		r.Admin(w, httptest.NewRequest("POST", "/list", nil))
		if strings.Contains(w.Body.String(), "offline") {
			break
		}
		if ctx.Err() != nil {
			t.Fatal("not offline")
		}
		time.Sleep(10 * time.Millisecond)
	}
	offline, err := p.WorkerGitLab(ctx, probe)
	check(err)
	if offline.Error != "worker_offline" {
		t.Fatal("offline result", offline.Error)
	}
	r.Close()
	r, e = relay.Open(cloud)
	check(e)
	check(r.Configure(srv.URL+prefix, key))
	current.Store(r)
	disconnect = connect()
	defer disconnect()
	request("/health", "", 403)
	client.Kill()
	_, p = start()
	recovered, e := p.RecoverExecutorOperation(ctx, &sdk.RecoverExecutorOperationRequest{Context: c, Profile: profile})
	check(e)
	if recovered.GetResource().GetResourceHandle() != h.resource.ResourceHandle {
		t.Fatal("lost handle")
	}
	_, e = p.AttachExecutorEnvironment(ctx, &sdk.AttachExecutorEnvironmentRequest{Context: c, Resource: h.resource, ExpectedRuntimeIdentity: "exec"})
	check(e)
	grant, e = resolve(created.Port)
	check(e)
	request("/health", "", 200)
	if _, e := os.Stat(filepath.Join(workspace, "proof.txt")); e != nil {
		t.Fatal(e)
	}
	past := time.Now().Add(-3 * time.Minute)
	check(os.Chtimes(filepath.Join(dir, h.resource.ResourceHandle, "heartbeat"), past, past))
	for {
		result, e := p.InspectExecutorEnvironment(ctx, &sdk.InspectExecutorEnvironmentRequest{Context: c, Resource: h.resource})
		check(e)
		if result.State == "terminated" {
			break
		}
		if ctx.Err() != nil {
			t.Fatal("worker did not expire")
		}
		time.Sleep(50 * time.Millisecond)
	}
	if _, e = p.AttachExecutorEnvironment(ctx, &sdk.AttachExecutorEnvironmentRequest{Context: c, Resource: h.resource, ExpectedRuntimeIdentity: "exec"}); e == nil {
		t.Fatal("expired runtime reattached")
	}
	for range 2 {
		out, e := p.DestroyExecutorEnvironment(ctx, &sdk.DestroyExecutorEnvironmentRequest{Context: c, Resource: h.resource, CleanupClaim: "claim"})
		check(e)
		if !out.ConfirmedAbsent {
			t.Fatal("not stopped")
		}
	}
	request("/health", "", 403)
	if _, e := os.Stat(filepath.Join(workspace, "proof.txt")); e != nil {
		t.Fatal(e)
	}
}

func exercisePrompt(t *testing.T, ws *websocket.Conn, workspace string) {
	t.Helper()
	if err := ws.SetReadDeadline(time.Now().Add(15 * time.Second)); err != nil {
		t.Fatal(err)
	}
	for _, step := range []struct {
		action  string
		payload map[string]string
	}{
		{"agent.initialize", map[string]string{"client_name": "test", "client_version": "1.0.0"}},
		{"agent.session.new", map[string]string{"cwd": "/workspace"}},
		{"agent.prompt", map[string]string{"text": "hello"}},
	} {
		if err := ws.WriteJSON(map[string]any{"type": "request", "id": step.action, "action": step.action, "payload": step.payload}); err != nil {
			t.Fatal(err)
		}
		for {
			var msg struct {
				ID, Type string
				Payload  json.RawMessage
			}
			if err := ws.ReadJSON(&msg); err != nil {
				t.Fatal(step.action, err)
			}
			if msg.ID != step.action {
				continue
			}
			if msg.Type != "response" || strings.Contains(string(msg.Payload), `"success":false`) {
				t.Fatalf("%s: %.220s", step.action, msg.Payload)
			}
			break
		}
	}
	if _, e := os.Stat(filepath.Join(workspace, "worker-marker")); e != nil {
		t.Fatal(e)
	}
}
