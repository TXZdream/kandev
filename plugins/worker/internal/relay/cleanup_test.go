package relay

import (
	"crypto/ed25519"
	"testing"

	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func TestRevokedCleanup(t *testing.T) {
	r, e := Open(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer r.Close()
	pub, key, _ := ed25519.GenerateKey(nil)
	token, _ := r.Invite("ws")
	id, _ := r.enroll(token, "test", pub)
	a := wire.Identity{Installation: "i", Workspace: "ws", Device: id, Operation: "op", Task: "t", Session: "s", Execution: "x", Environment: "env", Digest: "digest", Generation: 1}
	h, e := r.reserve(a)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = r.challenge(id); e == nil {
		t.Fatal("active device")
	}
	if e = r.Revoke(id); e != nil {
		t.Fatal(e)
	}
	c, e := r.challenge(id)
	if e != nil {
		t.Fatal(e)
	}
	if c.Handle != h || c.Generation != 1 {
		t.Fatal("wrong allocation")
	}
	c.Signature = ed25519.Sign(key, c.Message())
	bad := c
	bad.Generation++
	if r.confirm(bad) == nil {
		t.Fatal("accepted altered generation")
	}
	if e = r.confirm(c); e != nil {
		t.Fatal(e)
	}
	if r.confirm(c) == nil {
		t.Fatal("accepted reused receipt")
	}
	status, e := r.operation(t.Context(), wire.Request{Action: "destroy", Identity: a, Handle: h}, nil)
	if e != nil || status.Status != "absent" {
		t.Fatal("cleanup pending")
	}
}
