package connector

import (
	"encoding/json"
	sdk "github.com/kdlbs/kandev/pluginsdk"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestPolicy(t *testing.T) {
	dir := t.TempDir()
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if q.Header.Get("PRIVATE-TOKEN") != "supersecret" {
			t.Error("missing local auth")
		}
		switch q.URL.Path {
		case "/api/v4/user":
			w.Write([]byte(`{"id":17,"username":"local","email":"private"}`))
		case "/api/v4/projects/group/sub/project":
			w.Write([]byte(`{"id":11,"path_with_namespace":"group/sub/project","default_branch":"main"}`))
		case "/api/v4/projects/11/repository/branches":
			w.Write([]byte(`[{"name":"feature/a","private":"supersecret"}]`))
		default:
			t.Errorf("unexpected request %s", q.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer srv.Close()
	file := dir + "/gitlab.json"
	config := `{"origin":"` + srv.URL + `","token_file":"token","projects":[{"path":"group/sub/project"}]}`
	if os.WriteFile(file, []byte(config), 0600) != nil || os.WriteFile(dir+"/token", []byte("supersecret"), 0600) != nil {
		t.Fatal("fixture")
	}
	c := New(dir)
	c.client.Transport = srv.Client().Transport
	q := &sdk.WorkerGitLabRequest{Operation: "probe"}
	if c.Do(t.Context(), q).Error == "" {
		t.Fatal("unapproved policy")
	}
	if e := c.Approve(t.Context()); e != nil {
		t.Fatal(e)
	}
	result := c.Do(t.Context(), q)
	if result.Username != "local" || len(result.Projects) != 1 || result.Projects[0].Push || result.Projects[0].CreateMr {
		t.Fatal(result.Error)
	}
	q.Revision = result.Revision
	q.Operation = "branches"
	q.Project = "group/sub/project"
	got := c.Do(t.Context(), q)
	b, _ := json.Marshal(got)
	if !strings.Contains(string(got.Data), "feature/a") || strings.Contains(string(got.Data), "supersecret") || strings.Contains(string(b), "supersecret") {
		t.Fatal("branch projection")
	}
	q.Project = "other/project"
	if c.Do(t.Context(), q).Error == "" {
		t.Fatal("unapproved project")
	}
	q.Project = "group/sub/project"
	q.Operation = "create_mr"
	if c.Do(t.Context(), q).Error == "" {
		t.Fatal("write allowed")
	}
	q.Operation = "branches"
	os.Chmod(file, 0644)
	if c.Do(t.Context(), q).Error == "" {
		t.Fatal("insecure permissions")
	}
}
