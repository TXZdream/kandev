package worker

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"github.com/kdlbs/kandev/plugins/worker/internal/connector"
	"github.com/kdlbs/kandev/plugins/worker/internal/native"
	sdk "github.com/kdlbs/kandev/pluginsdk"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"sync"

	"github.com/kdlbs/kandev/plugins/worker/internal/supervisor"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
)

type Handler struct {
	native   *native.Manager
	gitlab   *connector.Connector
	dir, exe string
	mu       sync.Mutex
}

func NewHandler(dir, exe string) *Handler {
	return &Handler{native: native.New(dir), dir: dir, exe: exe, gitlab: connector.New(dir)}
}

var handle = regexp.MustCompile("^[a-f0-9]{64}$")

func (h *Handler) ServeHTTP(w http.ResponseWriter, q *http.Request) {
	id := q.Header.Get(wire.Handle)
	if id == "" && q.URL.Path == "/native" && q.Method == "POST" {
		var in wire.Auth
		if json.NewDecoder(http.MaxBytesReader(w, q.Body, 2048)).Decode(&in) != nil {
			w.WriteHeader(400)
			return
		}
		json.NewEncoder(w).Encode(h.native.Do(q.Context(), in))
		return
	}
	if id == "" && q.URL.Path == "/gitlab" && q.Method == "POST" {
		var input sdk.WorkerGitLabRequest
		if json.NewDecoder(http.MaxBytesReader(w, q.Body, 65536)).Decode(&input) != nil {
			http.Error(w, "invalid", 400)
			return
		}
		json.NewEncoder(w).Encode(h.gitlab.Do(q.Context(), &input))
		return
	}
	if id == "" && q.URL.Path == "/control" && q.Method == "POST" {
		var a wire.Request
		b, e := base64.RawURLEncoding.DecodeString(q.Header.Get(wire.Meta))
		if e == nil && json.Unmarshal(b, &a) == nil && handle.MatchString(a.Handle) {
			if status, e := h.action(q, a); e == nil {
				json.NewEncoder(w).Encode(wire.Response{Status: status})
				return
			}
		}
		http.Error(w, "control rejected", 409)
		return
	}
	if !handle.MatchString(id) {
		http.Error(w, "bad handle", 403)
		return
	}
	dir := filepath.Join(h.dir, id)
	port, _ := strconv.ParseUint(q.Header.Get(wire.Port), 10, 16)
	h.proxy(w, q, dir, uint32(port))
}

func (h *Handler) action(q *http.Request, a wire.Request) (string, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	dir := filepath.Join(h.dir, a.Handle)
	if a.Action != "start" && a.Action != "renew" && !supervisor.Matches(dir, a.Identity) {
		// Reservations can be cancelled before any bootstrap request reaches the device.
		if _, e := os.Stat(dir + "/identity"); a.Action != "destroy" || !os.IsNotExist(e) {
			return "", supervisor.Err
		}
	}
	switch a.Action {
	case "start":
		return "running", supervisor.Start(q.Context(), dir, h.exe, a, q.Body)
	case "destroy":
		return "absent", supervisor.Stop(dir)
	case "inspect":
		if supervisor.Terminated(dir) {
			return "terminated", nil
		}
		if !supervisor.Running(dir, supervisor.Control(dir)) {
			return "unknown", nil
		}
	case "renew":
		return "running", supervisor.Renew(dir)
	case "lease":
		if !supervisor.Running(dir, a.Port) {
			return "", supervisor.Err
		}
	default:
		return "", supervisor.Err
	}
	return "running", nil
}

func (h *Handler) proxy(w http.ResponseWriter, q *http.Request, dir string, port uint32) {
	proxy := httputil.ReverseProxy{Transport: &http.Transport{DisableCompression: true, DisableKeepAlives: true,
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) { return supervisor.Dial(ctx, dir, port) }},
		Rewrite: func(p *httputil.ProxyRequest) {
			p.Out.URL.Host = fmt.Sprintf("127.0.0.1:%d", port)
			p.Out.URL.Scheme = "http"
			p.Out.Host = p.Out.URL.Host
			p.Out.Header.Del(wire.Handle)
			p.Out.Header.Del(wire.Port)
			p.Out.Header.Del(wire.Meta)
		}}
	if port == supervisor.Control(dir) && q.URL.Path == "/api/v1/instances" && q.Method == "POST" {
		q.Header.Del("Accept-Encoding")
		proxy.ModifyResponse = func(resp *http.Response) error {
			if resp.StatusCode/100 != 2 {
				return nil
			}
			b, e := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
			resp.Body.Close()
			var created struct{ Port uint32 }
			if e != nil || json.Unmarshal(b, &created) != nil || created.Port == 0 || !supervisor.Owns(dir, created.Port) {
				return supervisor.Err
			}
			resp.Body = io.NopCloser(bytes.NewReader(b))
			return os.WriteFile(dir+"/instance", []byte(fmt.Sprint(created.Port)), 0600)
		}
	}
	proxy.ServeHTTP(w, q)
}
