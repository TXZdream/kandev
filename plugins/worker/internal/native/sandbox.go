package native

import (
	"context"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

const homePath = "/home/worker"

func directory(agent string) string {
	switch agent {
	case "codex":
		return ".codex"
	case "claude":
		return ".claude"
	default:
		return ".gemini"
	}
}

// Mount only the selected provider directory. Control files and other identities stay outside the sandbox.
func mounts(agent, home string) ([]string, error) {
	path, e := executable(agent)
	if e != nil {
		return nil, unavailable
	}
	dir := filepath.Join(home, directory(agent))
	if e = os.Mkdir(dir, 0700); e != nil && !os.IsExist(e) {
		return nil, e
	}
	st, e := os.Lstat(dir)
	if e != nil || !st.IsDir() {
		return nil, unavailable
	}
	args := []string{"--bind", dir, homePath + "/" + directory(agent)}
	if agent == "claude" {
		args = append(args, "--symlink", ".claude/worker-settings.json", homePath+"/.claude.json")
	}
	if !strings.HasPrefix(path, "/usr/") {
		target := "/native-bin/" + agent
		if i := strings.Index(path, "/lib/node_modules/"); i > 0 {
			root := path[:i]
			rel := strings.TrimPrefix(path, root+"/lib/node_modules/")
			parts := strings.Split(rel, "/")
			if len(parts) < 3 || !strings.HasPrefix(parts[0], "@") {
				return nil, unavailable
			}
			pkg := parts[0] + "/" + parts[1]
			args = append(args, "--ro-bind", root+"/lib/node_modules/"+pkg, "/opt/npm/"+pkg, "--symlink", "/opt/npm/"+rel, target)
		} else {
			args = append(args, "--ro-bind", path, target)
		}
	}
	if agent != "agy" {
		if node, err := exec.LookPath("node"); err == nil && !strings.HasPrefix(node, "/usr/") {
			args = append(args, "--ro-bind", node, "/native-bin/node")
			if npx, e := exec.LookPath("npx"); e == nil {
				npm := filepath.Join(filepath.Dir(npx), "../lib/node_modules/npm")
				if info, e := os.Stat(npm); e == nil && info.IsDir() {
					args = append(args, "--ro-bind", npm, "/opt/npm-cli", "--symlink", "/opt/npm-cli/bin/npx-cli.js", "/native-bin/npx", "--symlink", "/opt/npm-cli/bin/npm-cli.js", "/native-bin/npm")
				}
			}
		}
	}
	return args, nil
}
func command(ctx context.Context, agent, home string, argv ...string) (*exec.Cmd, error) {
	extra, err := mounts(agent, home)
	if err != nil {
		return nil, err
	}
	args := []string{"--unshare-all", "--share-net", "--die-with-parent", "--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64", "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--dir", homePath, "--chdir", homePath}
	for _, f := range []string{"/etc/resolv.conf", "/etc/hosts", "/etc/ssl/certs", "/etc/passwd", "/etc/group", "/etc/nsswitch.conf"} {
		args = append(args, "--ro-bind-try", f, f)
	}
	args = append(args, extra...)
	args = append(args, "--setenv", "PATH", "/native-bin:/usr/local/bin:/usr/bin:/bin", "--", agent)
	cmd := exec.CommandContext(ctx, "/usr/bin/bwrap", append(args, argv...)...)
	cmd.Env = []string{"HOME=" + homePath, "PATH=/usr/local/bin:/usr/bin:/bin", "LANG=C.UTF-8", "TERM=xterm-256color", "BROWSER=/bin/false"}
	cmd.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGKILL}
	return cmd, nil
}
func probe(parent context.Context, agent, home string) bool {
	ctx, cancel := context.WithTimeout(parent, 15*time.Second)
	defer cancel()
	switch agent {
	case "agy":
		return acp(ctx, agent, home, "acp", "--process-per-session")
	case "gemini":
		return acp(ctx, agent, home, "--acp")
	case "codex", "claude":
		args := []string{"login", "status"}
		if agent == "claude" {
			args = []string{"auth", "status"}
		}
		cmd, e := command(ctx, agent, home, args...)
		return e == nil && cmd.Run() == nil
	}
	return false
}
func acp(ctx context.Context, agent, home string, args ...string) bool {
	cmd, e := command(ctx, agent, home, args...)
	if e != nil {
		return false
	}
	in, e := cmd.StdinPipe()
	if e != nil {
		return false
	}
	out, e := cmd.StdoutPipe()
	if e != nil || cmd.Start() != nil {
		return false
	}
	defer func() { in.Close(); cmd.Process.Kill(); cmd.Wait() }()
	enc := json.NewEncoder(in)
	dec := json.NewDecoder(io.LimitReader(out, 2<<20))
	for i, method := range []string{"initialize", "session/new"} {
		params := map[string]any{"protocolVersion": 1, "clientInfo": map[string]string{"name": "zed", "version": "0.0.0"}, "clientCapabilities": map[string]any{}}
		if i == 1 {
			params = map[string]any{"cwd": "/tmp", "mcpServers": []any{}}
		}
		if enc.Encode(map[string]any{"jsonrpc": "2.0", "id": i + 1, "method": method, "params": params}) != nil {
			return false
		}
		for {
			var r struct {
				ID     int
				Result *struct{ SessionID string }
				Error  json.RawMessage
			}
			if dec.Decode(&r) != nil {
				return false
			}
			if r.ID != i+1 {
				continue
			}
			if r.Result == nil || len(r.Error) > 0 {
				return false
			}
			if i == 1 {
				return r.Result.SessionID != ""
			}
			break
		}
	}
	return false
}

func Mount(dir string, b *wire.NativeBinding) ([]string, error) {
	if b == nil {
		return nil, nil
	}
	if !valid.MatchString(b.Scope) || !valid.MatchString(b.Generation) || b.Agent == "" || wire.NativeAgent(b.Agent) != b.Agent {
		return nil, unavailable
	}
	root := base(dir, wire.Auth{Scope: b.Scope, Agent: b.Agent})
	if active(root) != b.Generation {
		return nil, unavailable
	}
	home := filepath.Join(root, b.Generation)
	if !probe(context.Background(), b.Agent, home) {
		return nil, unavailable
	}
	return mounts(b.Agent, home)
}
