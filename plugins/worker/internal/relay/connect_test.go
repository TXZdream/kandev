package relay

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/kdlbs/kandev/plugins/worker/internal/worker"
)

func TestConnectRevoke(t *testing.T) {
	r, e := Open(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	defer r.Close()
	srv := httptest.NewTLSServer(http.HandlerFunc(r.connect))
	defer srv.Close()
	r.origin = srv.URL
	dial := &websocket.Dialer{TLSClientConfig: srv.Client().Transport.(*http.Transport).TLSClientConfig}
	dir := t.TempDir()
	tok, _ := r.Invite("private")
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	id, e := worker.Register(ctx, dir, srv.URL, "desk", tok, dial)
	if e != nil {
		t.Fatal(e)
	}
	d, e := worker.Load(dir)
	if e != nil {
		t.Fatal(e)
	}
	done := make(chan error, 1)
	go func() { done <- d.Serve(ctx, http.NotFoundHandler(), dial) }()
	for {
		r.mu.Lock()
		online := r.live[id] != nil
		r.mu.Unlock()
		if online {
			break
		}
		select {
		case e := <-done:
			t.Fatal(e)
		case <-time.After(time.Millisecond):
		}
	}
	if e = r.Revoke(id); e != nil {
		t.Fatal(e)
	}
	select {
	case <-done:
	case <-ctx.Done():
		t.Fatal("connection still open")
	}
	if e = d.Serve(ctx, http.NotFoundHandler(), dial); e == nil || ctx.Err() != nil {
		t.Fatal("reconnect after revoke")
	}
}
