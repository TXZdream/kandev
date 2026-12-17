// Package native keeps provider logins in device-local, runtime-specific homes.
package native

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sync"
	"time"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

var valid = regexp.MustCompile("^[a-f0-9]{64}$")
var unavailable = errors.New("native sign-in unavailable or expired")

type pending struct {
	Request wire.Auth
	Expires int64
}
type Manager struct {
	dir    string
	mu     sync.Mutex
	p      *pending
	cancel context.CancelFunc
	prompt *devicePrompt
}

func New(dir string) *Manager {
	m := &Manager{dir: dir}
	m.Disconnect()
	return m
}
func (m *Manager) Disconnect() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.clear()
}
func (m *Manager) clear() {
	if m.cancel != nil {
		m.cancel()
		m.cancel = nil
		m.prompt = nil
	}
	os.Remove(filepath.Join(m.dir, "login.pending"))
	if m.p != nil {
		q := m.p.Request
		root := base(m.dir, q)
		if active(root) != q.Attempt {
			os.RemoveAll(filepath.Join(root, q.Attempt))
		}
		m.p = nil
	}
}
func base(dir string, q wire.Auth) string { return filepath.Join(dir, "native", q.Scope, q.Agent) }
func active(root string) string {
	b, _ := os.ReadFile(filepath.Join(root, "current"))
	if valid.Match(b) {
		return string(b)
	}
	return ""
}
func write(path string, b []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".auth-")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(b)
	if e := tmp.Close(); err != nil || e != nil {
		return unavailable
	}
	return os.Rename(tmp.Name(), path)
}
func state(s string) wire.AuthState { return wire.AuthState{State: s} }
func (m *Manager) Do(ctx context.Context, q wire.Auth) wire.AuthState {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !valid.MatchString(q.Scope) || q.Agent == "" || wire.NativeAgent(q.Agent) != q.Agent {
		return state("unsupported")
	}
	if m.p != nil && time.Now().Unix() >= m.p.Expires {
		m.clear()
		return state("expired")
	}
	root := base(m.dir, q)
	if m.p != nil {
		a := m.p.Request
		if a.Scope != q.Scope || a.Agent != q.Agent {
			return state("busy")
		}
		if q.Action == "launch" {
			return state("busy")
		}
		if q.Action == "cancel" && q.Attempt == a.Attempt {
			m.clear()
		} else {
			return m.poll(ctx, root)
		}
	}
	gen := active(root)
	switch q.Action {
	case "logout":
		if gen == "" || q.Attempt != gen {
			return state("stale")
		}
		if os.Remove(filepath.Join(root, "current")) != nil || os.RemoveAll(filepath.Join(root, gen)) != nil {
			return state("failed")
		}
		return state("signed_out")
	case "login", "device":
		return m.begin(q, root)
	case "cancel", "status", "launch":
	default:
		return state("unsupported")
	}
	if _, err := executable(q.Agent); err != nil {
		return state("missing")
	}
	if gen == "" {
		return state("signed_out")
	}
	if !probe(ctx, q.Agent, filepath.Join(root, gen)) {
		return wire.AuthState{State: "invalid", Generation: gen}
	}
	return wire.AuthState{State: "ready", Generation: gen}
}
func (m *Manager) begin(q wire.Auth, root string) wire.AuthState {
	if !valid.MatchString(q.Attempt) {
		return state("failed")
	}
	if _, err := executable(q.Agent); err != nil {
		return state("missing")
	}
	if os.MkdirAll(root, 0700) != nil || os.Mkdir(filepath.Join(root, q.Attempt), 0700) != nil {
		return state("stale")
	}
	m.p = &pending{Request: q, Expires: time.Now().Add(10 * time.Minute).Unix()}
	if q.Action == "device" {
		if q.Agent != "codex" || m.startDevice(filepath.Join(root, q.Attempt)) != nil {
			m.clear()
			return state("failed")
		}
		return m.waiting()
	}
	b, _ := json.Marshal(m.p)
	if write(filepath.Join(m.dir, "login.pending"), b) != nil {
		m.clear()
		return state("failed")
	}
	return m.waiting()
}
func (m *Manager) waiting() wire.AuthState {
	if m.prompt != nil {
		return wire.AuthState{State: "device", Code: m.prompt.Code(), Expires: m.p.Expires, Attempt: m.p.Request.Attempt}
	}
	return wire.AuthState{State: "waiting", Attempt: m.p.Request.Attempt, Expires: m.p.Expires}
}
func (m *Manager) poll(ctx context.Context, root string) wire.AuthState {
	q := m.p.Request
	dir := filepath.Join(root, q.Attempt)
	result, err := os.ReadFile(filepath.Join(dir, "result"))
	if err != nil {
		return m.waiting()
	}
	defer m.clear()
	if string(result) != "ok" || !probe(ctx, q.Agent, dir) {
		return state("failed")
	}
	previous := active(root)
	if write(filepath.Join(root, "current"), []byte(q.Attempt)) != nil {
		return state("failed")
	}
	if previous != "" && previous != q.Attempt {
		os.RemoveAll(filepath.Join(root, previous))
	}
	return wire.AuthState{State: "ready", Generation: q.Attempt}
}

// Login runs in a local terminal. The controller never handles the provider's prompts.
func Login(dir, id string) error {
	file := filepath.Join(dir, "login.pending")
	data, e := os.ReadFile(file)
	var p pending
	if e != nil || json.Unmarshal(data, &p) != nil || !valid.MatchString(id) || p.Request.Attempt != id || !valid.MatchString(p.Request.Scope) || time.Now().Unix() >= p.Expires {
		return unavailable
	}
	q := p.Request
	args := map[string][]string{"agy": {"acp", "--login"}, "claude": {"auth", "login"}, "codex": {"login", "--device-auth"}, "gemini": {}}
	argv, ok := args[q.Agent]
	if !ok {
		return unavailable
	}
	home := filepath.Join(base(dir, q), id)
	once, err := os.OpenFile(filepath.Join(home, "started"), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return unavailable
	}
	once.Close()
	ctx, cancel := context.WithDeadline(context.Background(), time.Unix(p.Expires, 0))
	defer cancel()
	go func() {
		ticker := time.NewTicker(500 * time.Millisecond)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				b, _ := os.ReadFile(file)
				if string(b) != string(data) {
					cancel()
					return
				}
			}
		}
	}()
	cmd, err := command(ctx, q.Agent, home, argv...)
	if err != nil {
		return err
	}
	cmd.Stdin = os.Stdin
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if cmd.Run() != nil {
		write(filepath.Join(home, "result"), []byte("failed"))
		return unavailable
	}
	return write(filepath.Join(home, "result"), []byte("ok"))
}

func executable(agent string) (string, error) {
	if agent == "" || wire.NativeAgent(agent) != agent {
		return "", unavailable
	}
	path, e := exec.LookPath(agent)
	if e != nil || !filepath.IsAbs(path) {
		return "", unavailable
	}
	return filepath.EvalSymlinks(path)
}
