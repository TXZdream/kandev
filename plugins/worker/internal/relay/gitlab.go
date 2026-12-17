package relay

import (
	"bytes"
	"context"
	"encoding/json"
	sdk "github.com/kdlbs/kandev/pluginsdk"
	"io"
	"net/http"
	"time"
)

func (r *Relay) Bind(id string) error {
	if !namePattern.MatchString(id) {
		return denied
	}
	if _, e := r.db.Exec("INSERT OR IGNORE INTO settings VALUES(1,?)", id); e != nil {
		return e
	}
	var v int
	return r.db.QueryRow("SELECT 1 FROM settings WHERE installation=?", id).Scan(&v)
}
func (r *Relay) gitlabScope(q *sdk.WorkerGitLabRequest) string {
	var revoked bool
	if r.db.QueryRow("SELECT revoked FROM devices,settings WHERE devices.id=? AND workspace=? AND installation=?", q.Device, q.Workspace, q.Installation).Scan(&revoked) != nil {
		return "worker_denied"
	}
	if revoked {
		return "worker_revoked"
	}
	return ""
}
func (r *Relay) gitlab(w http.ResponseWriter, req *http.Request) {
	var q sdk.WorkerGitLabRequest
	if json.NewDecoder(http.MaxBytesReader(w, req.Body, 65536)).Decode(&q) != nil {
		http.Error(w, "invalid", 400)
		return
	}
	out := r.query(req.Context(), &q)
	json.NewEncoder(w).Encode(out)
}
func (r *Relay) query(ctx context.Context, q *sdk.WorkerGitLabRequest) *sdk.WorkerGitLabResponse {
	fail := func(code string) *sdk.WorkerGitLabResponse { return &sdk.WorkerGitLabResponse{Error: code} }
	if code := r.gitlabScope(q); code != "" {
		return fail(code)
	}
	s := r.session(q.Device)
	if s == nil {
		return fail("worker_offline")
	}
	if s.NumStreams() > 64 {
		return fail("worker_busy")
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	b, _ := json.Marshal(q)
	req, _ := http.NewRequestWithContext(ctx, "POST", "http://worker/gitlab", bytes.NewReader(b))
	resp, e := transport(s).RoundTrip(req)
	if e != nil {
		return fail("worker_offline")
	}
	defer resp.Body.Close()
	out := new(sdk.WorkerGitLabResponse)
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(out) != nil {
		return fail("worker_incompatible")
	}
	if r.session(q.Device) != s || r.gitlabScope(q) != "" {
		return fail("worker_denied")
	}
	return out
}
