package relay

import (
	"testing"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func TestReservation(t *testing.T) {
	r, e := Open(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer r.Close()
	token, _ := r.Invite("ws")
	id, _ := r.enroll(token, "desk", make([]byte, 32))
	a := wire.Identity{Installation: "i", Workspace: "other", Device: id, Operation: "one", Task: "t", Execution: "x", Session: "s", Environment: "env", Digest: "digest", Generation: 1}
	if _, e = r.reserve(a); e == nil {
		t.Fatal("cross workspace")
	}
	a.Workspace = "ws"
	h, e := r.reserve(a)
	if e != nil {
		t.Fatal(e)
	}
	if again, e := r.reserve(a); e != nil || again != h {
		t.Fatal("duplicate")
	}
	a.Digest = "changed"
	if _, e = r.reserve(a); e == nil {
		t.Fatal("changed input")
	}
	a.Operation = "two"
	if _, e = r.reserve(a); e == nil {
		t.Fatal("busy")
	}
}

func TestStaleCleanupAndInstallation(t *testing.T) {
	r, e := Open(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer r.Close()
	token, _ := r.Invite("ws")
	id, _ := r.enroll(token, "desk", make([]byte, 32))
	a := wire.Identity{Installation: "first", Workspace: "ws", Device: id, Operation: "one", Task: "t", Execution: "x", Session: "s", Environment: "env", Digest: "digest", Generation: 1}
	h, e := r.reserve(a)
	if e != nil {
		t.Fatal(e)
	}
	cleanup := wire.Request{Action: "destroy", Handle: h, Identity: a}
	if _, e = r.operation(t.Context(), cleanup, nil); e == nil {
		t.Fatal("offline destroy reported success")
	}
	if _, e = r.db.Exec("UPDATE operations SET done=1 WHERE handle=?", h); e != nil {
		t.Fatal(e)
	}
	a.Operation = "new"
	a.Generation++
	a.Installation = "different"
	if _, e = r.reserve(a); e == nil {
		t.Fatal("cross installation")
	}
	a.Installation = "first"
	next, e := r.reserve(a)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = r.operation(t.Context(), cleanup, nil); e != nil {
		t.Fatal(e)
	}
	if replay, e := r.reserve(a); e != nil || replay != next {
		t.Fatal("stale cleanup retired successor")
	}
}
