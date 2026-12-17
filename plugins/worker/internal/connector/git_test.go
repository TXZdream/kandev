package connector

import (
	"net/http"
	"net/http/cgi"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func TestMain(m *testing.M) {
	if filepath.Base(os.Args[0]) == "git-remote-kandev" {
		if remoteHTTP(os.Args[1], os.Args[2], os.Getenv("TEST_GIT_SOCKET")) != nil {
			os.Exit(1)
		}
		os.Exit(0)
	}
	os.Exit(m.Run())
}

func TestWorkerGitLabSmartHTTP(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("HOME", dir)
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	git := func(args ...string) string {
		t.Helper()
		out, e := exec.Command("git", args...).CombinedOutput()
		if e != nil {
			t.Fatalf("%v: %v %s", args, e, out)
		}
		return strings.TrimSpace(string(out))
	}
	git("init", "--bare", "team/app.git")
	git("init", "src")
	git("-C", "src", "symbolic-ref", "HEAD", "refs/heads/main")
	git("-C", "team/app.git", "symbolic-ref", "HEAD", "refs/heads/main")
	git("-C", "src", "-c", "user.name=bot", "-c", "user.email=bot@example.org", "commit", "--allow-empty", "-m", "initial")
	git("-C", "src", "push", "../team/app.git", "HEAD:main")
	backend := &cgi.Handler{Path: git("--exec-path") + "/git-http-backend", Env: []string{"GIT_PROJECT_ROOT=" + dir, "GIT_HTTP_EXPORT_ALL=1", "REMOTE_USER=worker"}}
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v4/user":
			w.Write([]byte(`{"id":1,"username":"bot"}`))
		case "/api/v4/projects/team/app":
			w.Write([]byte(`{"id":2,"path_with_namespace":"team/app","default_branch":"main"}`))
		default:
			_, pass, ok := r.BasicAuth()
			if !ok || pass != "token-secret" {
				w.WriteHeader(403)
				return
			}
			backend.ServeHTTP(w, r)
		}
	}))
	defer srv.Close()
	if os.WriteFile("token", []byte("token-secret"), 0600) != nil || os.WriteFile("gitlab.json", []byte(`{"origin":"`+srv.URL+`","token_file":"token","projects":[{"path":"team/app","push":true}]}`), 0600) != nil {
		t.Fatal("fixture")
	}
	c := New(dir)
	c.client.Transport = srv.Client().Transport
	if err := c.Approve(t.Context()); err != nil {
		t.Fatal(err)
	}
	p, err := c.authorized(t.Context(), "")
	if err != nil {
		t.Fatal(err)
	}
	stop, err := c.StartBridge(wire.GitLabScope{Origin: srv.URL, Revision: p.revision, Projects: []string{"team/app"}}, func() bool { return true })
	if err != nil {
		t.Fatal(err)
	}
	defer stop()
	exe, err := os.Executable()
	if err != nil || os.Symlink(exe, "git-remote-kandev") != nil {
		t.Fatal("helper")
	}
	t.Setenv("TEST_GIT_SOCKET", dir+"/bridge/socket")
	t.Setenv("PATH", dir+":"+os.Getenv("PATH"))
	if err := os.Symlink(dir+"/bridge/config", dir+"/.gitconfig"); err != nil {
		t.Fatal(err)
	}
	url := srv.URL + "/team/app.git"
	git("clone", "--branch", "main", url, "checkout")
	git("-C", "checkout", "fetch", "origin")
	git("-C", "checkout", "push", "origin", "HEAD:refs/heads/task")
	if git("-C", "checkout", "config", "--get", "remote.origin.url") != url || git("-C", "team/app.git", "rev-parse", "task") != git("-C", "src", "rev-parse", "HEAD") {
		t.Fatal("origin or push")
	}
}
