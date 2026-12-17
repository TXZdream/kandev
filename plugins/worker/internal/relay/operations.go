package relay

import (
	"context"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"strconv"
	"time"

	"github.com/hashicorp/yamux"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

func encode(a wire.Identity) string { b, _ := json.Marshal(a); return string(b) }
func (r *Relay) reserve(a wire.Identity) (string, error) {
	r.authMu.Lock()
	defer r.authMu.Unlock()
	if a.Installation == "" || a.Workspace == "" || a.Task == "" || a.Session == "" || a.Execution == "" || a.Environment == "" || a.Operation == "" || a.Digest == "" {
		return "", denied
	}
	tx, e := r.db.Begin()
	if e != nil {
		return "", e
	}
	defer tx.Rollback()
	var ok int
	if tx.QueryRow("SELECT 1 FROM devices WHERE id=? AND workspace=? AND revoked=0", a.Device, a.Workspace).Scan(&ok) != nil {
		return "", denied
	}
	if _, e = tx.Exec("INSERT OR IGNORE INTO settings VALUES(1,?)", a.Installation); e != nil {
		return "", e
	}
	if tx.QueryRow("SELECT 1 FROM settings WHERE installation=?", a.Installation).Scan(&ok) != nil {
		return "", denied
	}
	if _, e = tx.Exec("INSERT OR IGNORE INTO operations(handle,device,op,identity) VALUES(?,?,?,?)", wire.Random(), a.Device, a.Operation, encode(a)); e != nil {
		return "", e
	}
	var h string
	if tx.QueryRow("SELECT handle FROM operations WHERE op=? AND identity=? AND done=0", a.Operation, encode(a)).Scan(&h) != nil {
		return "", denied
	}
	return h, tx.Commit()
}

func (r *Relay) ServeHTTP(w http.ResponseWriter, q *http.Request) {
	if q.URL.Path == "/v1/connect" {
		r.connect(w, q)
		return
	}
	if q.URL.Path == "/v1/provider" || q.URL.Path == "/v1/gitlab" {
		if q.Method != "POST" || r.token == "" || subtle.ConstantTimeCompare([]byte(q.Header.Get("Authorization")), []byte("Bearer "+r.token)) != 1 {
			http.Error(w, "denied", 403)
			return
		}
		if q.URL.Path == "/v1/gitlab" {
			r.gitlab(w, q)
			return
		}
		var a wire.Request
		b, e := base64.RawURLEncoding.DecodeString(q.Header.Get(wire.Meta))
		if e != nil || json.Unmarshal(b, &a) != nil {
			http.Error(w, "bad request", 400)
			return
		}
		result, e := r.operation(q.Context(), a, http.MaxBytesReader(w, q.Body, wire.Limit))
		if e != nil {
			http.Error(w, "worker unavailable", 409)
			return
		}
		json.NewEncoder(w).Encode(result)
		return
	}
	r.ProxySession(w, q)
}

func (r *Relay) session(id string) *yamux.Session {
	r.mu.Lock()
	defer r.mu.Unlock()
	s := r.live[id]
	if s == nil || s.IsClosed() {
		return nil
	}
	return s
}

func transport(s *yamux.Session) *http.Transport {
	return &http.Transport{DisableKeepAlives: true, DisableCompression: true, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) { return s.Open() }}
}

func call(ctx context.Context, s *yamux.Session, a wire.Request, body io.Reader) (wire.Response, error) {
	var out wire.Response
	req, e := http.NewRequestWithContext(ctx, "POST", "http://worker/control", body)
	if e != nil {
		return out, e
	}
	b, _ := json.Marshal(a)
	req.Header.Set(wire.Meta, base64.RawURLEncoding.EncodeToString(b))
	resp, e := transport(s).RoundTrip(req)
	if e != nil {
		return out, e
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return out, denied
	}
	e = json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&out)
	return out, e
}

func (r *Relay) operation(ctx context.Context, a wire.Request, body io.Reader) (wire.Response, error) {
	var out wire.Response
	if a.Action == "reserve" {
		if r.session(a.Device) == nil {
			return out, denied
		}
		h, e := r.reserve(a.Identity)
		out.Handle = h
		return out, e
	}
	var h, identity string
	var done bool
	e := r.db.QueryRow("SELECT handle,identity,done FROM operations WHERE op=?", a.Operation).Scan(&h, &identity, &done)
	if errors.Is(e, sql.ErrNoRows) && a.Action == "recover" {
		out.Status = "absent"
		return out, nil
	}
	if e != nil || identity != encode(a.Identity) || (a.Handle != h && a.Action != "recover" && !(a.Action == "destroy" && a.Handle == "")) {
		return out, denied
	}
	out.Handle = h
	a.Handle = h
	if done {
		out.Status = "absent"
		return out, nil
	}
	if a.Action == "recover" {
		out.Status = "found"
		return out, nil
	}
	s := r.session(a.Device)
	if s == nil {
		return out, denied
	}
	switch a.Action {
	case "start", "inspect", "destroy", "lease":
	default:
		return out, denied
	}
	a.Native = nil
	if a.Action == "start" {
		a.Native, e = r.nativeBinding(a.Identity)
		if e != nil || s != r.session(a.Device) {
			return out, denied
		}
	}
	ans, e := call(ctx, s, a, body)
	if e != nil {
		return out, e
	}
	out.Status = ans.Status
	switch a.Action {
	case "destroy":
		if ans.Status != "absent" {
			return out, denied
		}
		_, e = r.db.Exec("UPDATE operations SET done=1 WHERE handle=?", h)
	case "lease":
		if ans.Status != "running" {
			return out, denied
		}
		return r.grant(a, s)
	}
	return out, e
}

func (r *Relay) grant(a wire.Request, s *yamux.Session) (wire.Response, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out wire.Response
	if r.live[a.Device] != s {
		return out, denied
	}
	end := time.Now().Add(90 * time.Second)
	out.Grant = wire.Random()
	out.Expiry = end.UTC().Format(time.RFC3339)
	r.db.Exec("DELETE FROM leases WHERE expiry<=?", time.Now().Unix())
	_, e := r.db.Exec("INSERT INTO leases SELECT ?,?,?,epoch,? FROM devices WHERE id=? AND revoked=0", wire.Hash(out.Grant), a.Handle, a.Port, end.Unix(), a.Device)
	return out, e
}

func (r *Relay) ProxySession(w http.ResponseWriter, q *http.Request) {
	r.mu.Lock()
	var id, h string
	var port int
	e := r.db.QueryRow(`SELECT d.id,o.handle,l.port FROM leases l JOIN operations o ON l.handle=o.handle JOIN devices d ON o.device=d.id
 WHERE l.hash=? AND l.epoch=d.epoch AND l.expiry>? AND d.revoked=0 AND o.done=0`, wire.Hash(q.Header.Get(wire.Lease)), time.Now().Unix()).Scan(&id, &h, &port)
	s := r.live[id]
	r.mu.Unlock()
	if e != nil || s == nil {
		http.Error(w, "invalid lease", 403)
		return
	}
	proxy := httputil.ReverseProxy{Transport: transport(s), Rewrite: func(p *httputil.ProxyRequest) {
		p.Out.URL.Scheme = "http"
		p.Out.URL.Host = "worker"
		p.Out.Host = "worker"
		p.Out.Header.Del(wire.Lease)
		p.Out.Header.Del(wire.Meta)
		p.Out.Header.Set(wire.Handle, h)
		p.Out.Header.Set(wire.Port, strconv.Itoa(port))
	}}
	proxy.ServeHTTP(w, q)
}
