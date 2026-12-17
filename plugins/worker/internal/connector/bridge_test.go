package connector

import (
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
)

func TestBridge(t *testing.T) {
	dir := t.TempDir()
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v4/user":
			w.Write([]byte(`{"id":1,"username":"worker"}`))
		case "/api/v4/projects/team/app":
			w.Write([]byte(`{"id":2,"path_with_namespace":"team/app","default_branch":"main"}`))
		case "/team/app.git/info/refs":
			_, pass, ok := r.BasicAuth()
			if !ok || pass != "local-only" || r.Header.Get("Cookie") != "" {
				t.Error("credential boundary")
			}
			w.Header().Set("Content-Type", "application/x-git-upload-pack-advertisement")
			w.Header().Set("Set-Cookie", "local-only")
			w.Write([]byte("refs"))
		default:
			t.Error(r.URL.Path)
		}
	}))
	defer srv.Close()
	if os.WriteFile(dir+"/token", []byte("local-only"), 0600) != nil || os.WriteFile(dir+"/gitlab.json", []byte(`{"origin":"`+srv.URL+`","token_file":"token","projects":[{"path":"team/app"}]}`), 0600) != nil {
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
	scope := wire.GitLabScope{Origin: srv.URL, Revision: p.revision, Projects: []string{"team/app"}}
	h := c.bridge(scope)
	for path, status := range map[string]int{"/0/info/refs?service=git-upload-pack": 200, "/0/info/refs?service=git-receive-pack": 403, "/1/info/refs?service=git-upload-pack": 403, "/0/../api/v4/user": 403, "/0/info/refs?service=git-upload-pack&extra=1": 403} {
		r := httptest.NewRequest("GET", path, nil)
		r.Header.Set("Cookie", "untrusted")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status || w.Header().Get("Set-Cookie") != "" || status == 200 && w.Body.String() != "refs" {
			t.Fatal(path, w.Code)
		}
	}
}
