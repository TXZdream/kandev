package relay

import (
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	sdk "github.com/kdlbs/kandev/pluginsdk"
	"testing"
)

func TestWorkerGitLabScope(t *testing.T) {
	r, e := Open(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer r.Close()
	tok, _ := r.Invite("ws")
	id, _ := r.enroll(tok, "dev", make([]byte, 32))
	q := &sdk.WorkerGitLabRequest{Workspace: "ws", Installation: "host", Device: id}
	if r.gitlabScope(q) == "" {
		t.Fatal("first query claimed installation")
	}
	if e = r.Bind("host"); e != nil {
		t.Fatal(e)
	}
	if r.gitlabScope(q) != "" {
		t.Fatal("expected authorized worker")
	}
	q.Workspace = "other"
	if r.gitlabScope(q) == "" {
		t.Fatal("cross workspace")
	}
	q.Workspace = "ws"
	q.Device = wire.Random()
	if r.gitlabScope(q) == "" {
		t.Fatal("wrong device")
	}
	q.Device = id
	r.Revoke(id)
	if r.gitlabScope(q) != "worker_revoked" {
		t.Fatal("revoked worker")
	}
}
