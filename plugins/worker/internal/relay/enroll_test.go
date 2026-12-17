package relay

import (
	"crypto/ed25519"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestSingleUse(t *testing.T) {
	dir := t.TempDir()
	r, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	token, err := r.Invite("ws")
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	var wins atomic.Int32

	var id string
	for range 10 {
		wg.Go(func() {
			pub, _, _ := ed25519.GenerateKey(nil)
			d, e := r.enroll(token, "device", pub)
			if e == nil {
				wins.Add(1)
				id = d
			}
		})
	}
	wg.Wait()
	if wins.Load() != 1 {
		t.Fatal(wins.Load())
	}
	pub, _, _ := ed25519.GenerateKey(nil)
	expired, _ := r.Invite("ws")
	r.db.Exec("UPDATE invites SET expiry=?", time.Now().Unix()-1)
	if _, e := r.enroll(expired, "other", pub); e == nil {
		t.Fatal("expired invitation")
	}
	r.Close()
	r, err = Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	if _, e := r.key(id); e != nil {
		t.Fatal(e)
	}
	if e := r.Revoke(id); e != nil {
		t.Fatal(e)
	}
	if _, e := r.key(id); e == nil {
		t.Fatal("revoked key accepted")
	}
}
