package relay

import (
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	"testing"
	"time"
)

func TestManagedPairing(t *testing.T) {
	dir := t.TempDir()
	r, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	if err = r.Bind("install"); err != nil {
		t.Fatal(err)
	}
	inv, err := r.Invitation("office", "owner")
	if err != nil {
		t.Fatal(err)
	}
	key := make([]byte, 32)
	h := wire.Hello{Name: "desk", Invite: inv.ID, Key: key}
	if id, e := r.candidate(h); e != nil || id != "" {
		t.Fatal("unapproved", id, e)
	}
	if _, e := r.Approve("office", "other", inv.ID, wire.Sum(key)); e == nil {
		t.Fatal("wrong owner")
	}
	if _, e := r.Approve("elsewhere", "owner", inv.ID, wire.Sum(key)); e == nil {
		t.Fatal("wrong workspace")
	}
	if _, e := r.Approve("office", "owner", inv.ID, "mismatch"); e == nil {
		t.Fatal("wrong fingerprint")
	}
	id, e := r.Approve("office", "owner", inv.ID, wire.Sum(key))
	if e != nil || len(id) != 64 {
		t.Fatal(e)
	}
	r.Close()
	r, err = Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	if got, e := r.candidate(h); got != id || e != nil {
		t.Fatal("lost response", e)
	}
	if got, e := r.Approve("office", "owner", inv.ID, wire.Sum(key)); got != id || e != nil {
		t.Fatal("duplicate", e)
	}
	if r.Revoke(id) != nil {
		t.Fatal("revoke")
	}
	if _, e := r.candidate(h); e == nil {
		t.Fatal("revoked")
	}
	for _, cancel := range []bool{false, true} {
		x, err := r.Invitation("office", "owner")
		if err != nil {
			t.Fatal(err)
		}
		h.Invite = x.ID
		if cancel {
			err = r.Cancel("office", "owner", x.ID)
		} else {
			_, err = r.db.Exec("UPDATE pairing SET expiry=? WHERE id=?", time.Now().Unix()-1, x.ID)
		}
		if err != nil {
			t.Fatal(err)
		}
		if _, err = r.candidate(h); err == nil {
			t.Fatal("inactive invitation")
		}
	}
}
