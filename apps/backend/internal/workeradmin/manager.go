// Package workeradmin manages the bundled outbound worker on authenticated hosts.
package workeradmin

import (
	"bytes"
	"context"
	"crypto/sha256"
	"embed"
	"errors"
	"fmt"
	"github.com/kandev/kandev/internal/auth/authn"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/kandev/kandev/internal/gitlab"
	"github.com/kandev/kandev/internal/plugins"
	"github.com/kandev/kandev/internal/plugins/store"
	taskservice "github.com/kandev/kandev/internal/task/service"
	"github.com/kdlbs/kandev/plugins/worker/managed"
)

//go:embed assets install.sh
var bundle embed.FS

const (
	workerID       = "kandev-plugin-worker"
	version        = "0.3.0"
	previousDigest = "f0ab4ea03227f6ae1f3fd101e5ad359bfca79f198b2a8c1cf5e3af2913e5d5fd"
	ready          = "ready"
	available      = "available"
	external       = "external"
	blocked        = "blocked"
)

var safeOrigin = regexp.MustCompile(`^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$`)

func validPublicOrigin(origin string) bool {
	return safeOrigin.MatchString(origin) && managed.ValidOrigin(origin)
}

type Manager struct {
	ownerIdentity                  func(context.Context, string) (authn.Identity, bool)
	seed                           func(context.Context, string) error
	failed                         map[string][]string
	enabledAgent                   func(string) bool
	multiTenant                    bool
	mu                             sync.Mutex
	registry                       *plugins.Service
	tasks                          *taskservice.Service
	gitlab                         *gitlab.Service
	dir, origin, installation, pin string
	enabled                        bool
	relay                          *managed.Server
}

func New(base, dir string, registry *plugins.Service, tasks *taskservice.Service, gl *gitlab.Service, enabled, multiTenant bool) *Manager {
	m := &Manager{origin: strings.TrimRight(base, "/"), dir: filepath.Join(dir, "worker-relay"), registry: registry, tasks: tasks, gitlab: gl, enabled: enabled, multiTenant: multiTenant}
	if registry != nil {
		registry.SetNativeWorker(m.prepareNative)
	}
	if m.prerequisite() == "" {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		m.resume(ctx)
	}
	return m
}

func (m *Manager) Close() error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.relay != nil {
		m.relay.Close()
		m.relay = nil
	}
	return nil
}

func (m *Manager) prerequisite() string {
	switch {
	case !m.enabled:
		return "authentication"
	case m.registry == nil || m.tasks == nil || runtime.GOOS != "linux" || runtime.GOARCH != "amd64":
		return "unsupported"
	case !validPublicOrigin(m.origin):
		return "https"
	}
	for _, name := range []string{"assets/worker.bin", "assets/provider.tar.gz", "assets/provider.sha256"} {
		f, err := bundle.Open(name)
		if err != nil {
			return "artifacts"
		}
		_ = f.Close()
	}
	return ""
}

func digest(data []byte) string { return fmt.Sprintf("%x", sha256.Sum256(data)) }
func verified(rec *store.Record) bool {
	expected, err := bundle.ReadFile("assets/provider.sha256")
	if err != nil || rec.InstallPath == "" {
		return false
	}
	b, err := os.ReadFile(filepath.Join(rec.InstallPath, "server", "plugin-linux-amd64"))
	if err != nil {
		return false
	}
	if rec.Version == "0.2.0" {
		return digest(b) == previousDigest
	}
	return rec.Version == version && digest(b) == strings.TrimSpace(string(expected))
}

func (m *Manager) resume(ctx context.Context) {
	rec, err := m.registry.Get(workerID)
	if err != nil || rec.Status != plugins.StatusActive || rec.Version != version {
		return
	}
	config, err := m.registry.WorkerCredential(ctx)
	if err != nil {
		return
	}
	prefix := m.origin + managed.Prefix + "#"
	if !strings.HasPrefix(config, prefix) {
		return
	}
	token := strings.TrimPrefix(config, prefix)
	pin, err := os.ReadFile(filepath.Join(m.dir, "binding"))
	if err != nil {
		return
	}
	binary, e := os.ReadFile(filepath.Join(rec.InstallPath, "server", "plugin-linux-amd64"))
	if e != nil || string(pin) != digest([]byte(rec.InstallationID+config))+digest(binary) {
		return
	}
	r, err := managed.Open(m.dir, m.origin+managed.Prefix, rec.InstallationID, token)
	if err == nil {
		r.OnReport(m.onReport)
		m.relay = r
		m.installation = rec.InstallationID
		m.pin = digest([]byte(rec.InstallationID + config))
	}
}

func (m *Manager) state(ctx context.Context) string {
	if reason := m.prerequisite(); reason != "" {
		return reason
	}
	rec, err := m.registry.Get(workerID)
	if errors.Is(err, store.ErrNotFound) && m.relay == nil {
		return available
	}
	if err != nil || rec.Status != plugins.StatusActive {
		return blocked
	}
	if m.relay != nil {
		config, e := m.registry.WorkerCredential(ctx)
		if e != nil || digest([]byte(rec.InstallationID+config)) != m.pin || rec.InstallationID != m.installation || rec.Version != version {
			return blocked
		}
		return ready
	}
	return m.unconfigured(ctx, rec)
}
func (m *Manager) unconfigured(ctx context.Context, rec *store.Record) string {
	credential, err := m.registry.WorkerCredential(ctx)
	if err != nil {
		return blocked
	}
	if strings.Contains(credential, managed.Prefix+"#") {
		return blocked
	}
	if credential != "" {
		return external
	}
	if !verified(rec) {
		return blocked
	}
	profiles, err := m.tasks.ListAllExecutorProfiles(ctx)
	if err != nil {
		return blocked
	}
	for _, p := range profiles {
		if p.Config["worker_id"] != "" {
			return external
		}
	}
	return available
}

func (m *Manager) setup(ctx context.Context) error {
	if m.state(ctx) != available {
		return errors.New("worker setup unavailable")
	}
	rec, err := m.registry.Get(workerID)
	if errors.Is(err, store.ErrNotFound) || err == nil && rec.Version != version {
		archive, readErr := bundle.ReadFile("assets/provider.tar.gz")
		if readErr != nil {
			return readErr
		}
		rec, err = m.registry.Install(ctx, bytes.NewReader(archive))
	}
	if err != nil || rec == nil || !verified(rec) || rec.Version != version {
		return errors.New("worker package unavailable")
	}
	if err = os.MkdirAll(m.dir, 0700); err != nil {
		return err
	}
	credential := m.origin + managed.Prefix + "#" + managed.Random()
	expected, err := bundle.ReadFile("assets/provider.sha256")
	if err != nil {
		return err
	}
	pin := digest([]byte(rec.InstallationID+credential)) + strings.TrimSpace(string(expected))
	if err = os.WriteFile(filepath.Join(m.dir, "binding"), []byte(pin), 0600); err != nil {
		return err
	}
	if err = m.registry.InitializeWorker(ctx, rec.InstallationID, credential); err != nil {
		return err
	}
	m.resume(ctx)
	if m.relay == nil {
		return errors.New("worker relay unavailable")
	}
	return nil
}

func (m *Manager) MountTransport(router *gin.Engine) {
	router.Any(managed.Prefix+"/*route", func(c *gin.Context) {
		m.mu.Lock()
		r := m.relay
		if r == nil || m.state(c.Request.Context()) != ready {
			m.mu.Unlock()
			c.AbortWithStatus(http.StatusServiceUnavailable)
			return
		}
		m.mu.Unlock()
		if c.Request.Method == http.MethodGet && c.Param("route") == "/download/install.sh" {
			c.Data(http.StatusOK, "text/plain", installer)
			return
		}
		if c.Request.Method == http.MethodGet && c.Param("route") == "/download/linux-amd64" {
			data, err := bundle.ReadFile("assets/worker.bin")
			if err != nil {
				c.AbortWithStatus(http.StatusServiceUnavailable)
				return
			}
			c.Data(http.StatusOK, "application/octet-stream", data)
			return
		}
		r.ServeHTTP(c.Writer, c.Request)
	})
}

var installer, _ = bundle.ReadFile("install.sh")
var workerDigest = sync.OnceValue(func() string {
	data, _ := bundle.ReadFile("assets/worker.bin")
	return digest(data)
})

func (m *Manager) command(invite string) string {
	return fmt.Sprintf(`(set -eu; f=$(mktemp); trap 'rm -f "$f"' EXIT; curl -fsS --connect-timeout 15 --max-time 180 --proto '=https' --max-filesize 65536 -o "$f" "%s%s/download/install.sh"; echo "%s  $f" | sha256sum -c -; bash "$f" "%s" %s %s)`, m.origin, managed.Prefix, digest(installer), m.origin, invite, workerDigest())
}
