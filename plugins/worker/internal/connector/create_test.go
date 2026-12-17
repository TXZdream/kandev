package connector

import (
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestWorkerGitLabUncertainWrite(t *testing.T) {
	var posts atomic.Int32
	var visible atomic.Bool
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/api/v4/projects/7/repository/branches/task":
			w.Write([]byte(`{"commit":{"id":"sha"}}`))
		case r.Method == "POST":
			posts.Add(1)
			w.WriteHeader(http.StatusBadGateway)
		case visible.Load():
			w.Write([]byte(`[{"iid":3,"source_project_id":7,"target_project_id":7,"sha":"sha","source_branch":"task","target_branch":"main"}]`))
		default:
			w.Write([]byte("[]"))
		}
	}))
	defer srv.Close()
	c := New(t.TempDir())
	c.client.Transport = srv.Client().Transport
	p := policy{Origin: srv.URL, revision: "r"}
	pr := Project{ID: 7, Path: "team/app", CreateMR: true}
	q := &query{Project: pr.Path, RequestId: "one", Source: "task", Target: "main", Title: "MR", Sha: "other"}
	out := &result{}
	if c.create(t.Context(), p, pr, q, out) != invalid || posts.Load() != 0 {
		t.Fatal("unverified head")
	}
	q.Sha = "sha"
	for _, id := range []string{"one", "two"} {
		q.RequestId = id
		if c.create(t.Context(), p, pr, q, out) != uncertain || posts.Load() != 1 {
			t.Fatal("ambiguous retry")
		}
	}
	visible.Store(true)
	if c.create(t.Context(), p, pr, q, out) != nil || posts.Load() != 1 || len(out.Data) == 0 {
		t.Fatal("reconciliation")
	}
}
