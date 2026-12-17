package workeradmin

import (
	"github.com/gin-gonic/gin"
	"github.com/kandev/kandev/internal/auth/authn"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestWorkerAdminScope(t *testing.T) {
	r := gin.New()
	m := New("https://example.org", t.TempDir(), nil, nil, nil, true, false)
	m.MountTransport(r)
	m.MountAdmin(r)
	for _, path := range []string{"/api/v1/workspaces/a/workers", "/api/worker-relay/admin", "/api/worker-relay/runtime/api/v1/users"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code < 400 {
			t.Fatal(path, w.Code)
		}
	}
}
func TestManagedWorkerBootstrap(t *testing.T) {
	for _, origin := range []string{"http://example.org", "https://foo/path", "https://user@example.org", "https://foo';echo"} {
		if validPublicOrigin(origin) {
			t.Fatal(origin)
		}
	}
	if !validPublicOrigin("https://gitlab.internal:12443") {
		t.Fatal("port")
	}
}

func TestWorkerAdminRequiresBrowser(t *testing.T) {
	admin := authn.Identity{Role: authn.RoleAdmin, SessionID: "session"}
	if !browserAdmin(admin) {
		t.Fatal("browser session denied")
	}
	for _, id := range []authn.Identity{
		{Role: authn.RoleAdmin, TokenID: "token"},
		{Role: authn.RoleAdmin, Synthetic: true, SessionID: "session"},
		{SessionID: "session"},
	} {
		if browserAdmin(id) {
			t.Fatal("unexpected worker access")
		}
	}
}

func TestManagedWorkerCommand(t *testing.T) {
	manager := Manager{origin: "https://example.org:12443"}
	id := strings.Repeat("a", 64)
	cmd := manager.command(id)
	if !strings.Contains(cmd, digest(installer)) || !strings.Contains(cmd, id) || !strings.Contains(cmd, workerDigest()) || strings.Contains(cmd, "| bash") {
		t.Fatal("missing installer verification")
	}
}

func TestWorkerAdminUsesHostOriginPolicy(t *testing.T) {
	for _, tc := range []struct {
		header string
		want   bool
	}{{"1", true}, {"", false}} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodPost, "http://192.168.1.10:38429/workers/setup", strings.NewReader("{}"))
		c.Request.Header.Set("Origin", "http://192.168.1.10:38429")
		c.Request.Header.Set("X-Kandev-Worker-Admin", tc.header)
		if ok := bindMutation(c, &request{}); ok != tc.want {
			t.Fatalf("header %q: accepted=%v", tc.header, ok)
		}
	}
}

func TestWorkerAgentDiscovery(t *testing.T) {
	got := workerAgents("codex bad codex agy claude gemini opencode", func(id string) bool { return id != "gemini" })
	if strings.Join(got, ",") != "codex-acp,antigravity-acp,claude-acp,opencode-acp" {
		t.Fatal(got)
	}
}
