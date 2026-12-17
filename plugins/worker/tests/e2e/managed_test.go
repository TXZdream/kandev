package e2e

import (
	"bytes"
	"context"
	"github.com/gorilla/websocket"
	"github.com/kdlbs/kandev/plugins/worker/internal/worker"
	"github.com/kdlbs/kandev/plugins/worker/managed"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestManagedPairing(t *testing.T) {
	dir := t.TempDir()
	s := httptest.NewUnstartedServer(nil)
	origin := "https://" + s.Listener.Addr().String()
	r, e := managed.Open(dir, origin+managed.Prefix, "installation", managed.Random())
	if e != nil {
		t.Fatal(e)
	}
	defer r.Close()
	s.Config.Handler = r
	s.StartTLS()
	defer s.Close()
	if _, err := managed.Open(dir, origin+managed.Prefix, "installation", managed.Random()); err == nil {
		t.Fatal("second writer")
	}
	inv, e := r.Invitation("ws", "owner")
	if e != nil {
		t.Fatal(e)
	}
	dialer := &websocket.Dialer{TLSClientConfig: s.Client().Transport.(*http.Transport).TLSClientConfig}
	wd := t.TempDir()
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	done := make(chan error, 1)
	var log bytes.Buffer
	go func() { done <- worker.Pair(ctx, wd, origin, "laptop", inv.ID, dialer, &log) }()
	for {
		p, err := r.Pending("ws", "owner")
		if err != nil {
			t.Fatal(err)
		}
		if p != nil && p.Fingerprint != "" {
			if _, e = r.Approve("ws", "owner", inv.ID, p.Fingerprint); e != nil {
				t.Fatal(e)
			}
			break
		}
		select {
		case e := <-done:
			t.Fatal(e)
		case <-ctx.Done():
			t.Fatal("no proof")
		case <-time.After(time.Millisecond * 20):
		}
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	d, e := worker.Load(wd)
	if e != nil {
		t.Fatal(e)
	}
	go func() { done <- d.Serve(ctx, worker.NewHandler(wd, ""), dialer) }()
	for {
		m, e := r.Machines("ws", "owner")
		if e != nil {
			t.Fatal(e)
		}
		if len(m) == 1 && m[0].State == "online" && m[0].Version == "0.4.0" {
			break
		}
		select {
		case e := <-done:
			t.Fatal(e)
		case <-ctx.Done():
			t.Fatal("not online")
		case <-time.After(time.Millisecond * 20):
		}
	}
	if e = r.Linked("ws", "owner", d.ID); e != nil {
		t.Fatal(e)
	}
	q := managed.Auth{Agent: "agy", Action: "status"}
	if _, err := r.Auth(ctx, "installation", "ws", "wrong", d.ID, q); err == nil {
		t.Fatal("cross-owner status")
	}
	status, e := r.Auth(ctx, "installation", "ws", "owner", d.ID, q)
	if e != nil || status.State != "missing" && status.State != "signed_out" {
		t.Fatal(e, status)
	}
	if e = r.Revoke(d.ID); e != nil {
		t.Fatal(e)
	}
	select {
	case <-done:
	case <-ctx.Done():
		t.Fatal("revocation")
	}
}
