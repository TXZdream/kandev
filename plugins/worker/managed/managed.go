// Package managed hosts a dedicated worker relay on the Kandev server.
package managed

import (
	"errors"
	"github.com/kdlbs/kandev/plugins/worker/internal/relay"
	"github.com/kdlbs/kandev/plugins/worker/internal/wire"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const Prefix = wire.ManagedPrefix

type Auth = wire.Auth
type AuthState = wire.AuthState
type NativeLaunch = relay.NativeLaunch
type Machine = relay.Machine
type Pairing = relay.Pairing
type Server struct {
	*relay.Relay
	lock *os.File
}

func ProfileID(device string) string { return wire.ProfileID(device) }
func Random() string                 { return wire.Random() }
func ValidOrigin(s string) bool      { return wire.ValidOrigin(s) }
func Open(dir, origin, installation, token string) (*Server, error) {
	if e := os.MkdirAll(dir, 0700); e != nil {
		return nil, e
	}
	f, e := lockDir(filepath.Join(dir, "lock"))
	if e != nil {
		return nil, e
	}
	r, e := relay.Open(dir)
	if e != nil {
		f.Close()
		return nil, e
	}
	if r.Configure(origin, token) != nil || r.Bind(installation) != nil {
		r.Close()
		f.Close()
		return nil, errors.New("worker relay configuration mismatch")
	}
	return &Server{r, f}, nil
}
func (s *Server) Close() { s.Relay.Close(); s.lock.Close() }
func (s *Server) ServeHTTP(w http.ResponseWriter, q *http.Request) {
	p := strings.TrimPrefix(q.URL.Path, Prefix)
	if q.URL.RawPath != "" || strings.Contains(p, "..") || strings.Contains(p, "//") || q.Header.Get("Cookie") != "" {
		w.WriteHeader(403)
		return
	}
	switch p {
	case "/v1/provider", "/v1/gitlab", "/v1/connect":
		if q.Header.Get("Origin") != "" {
			w.WriteHeader(403)
			return
		}
		http.StripPrefix(Prefix, s.Relay).ServeHTTP(w, q)
	default:
		if !strings.HasPrefix(p, "/runtime/") || q.Header.Get(wire.Lease) == "" {
			w.WriteHeader(403)
			return
		}
		http.StripPrefix(Prefix+"/runtime", http.HandlerFunc(s.Relay.ProxySession)).ServeHTTP(w, q)
	}
}
