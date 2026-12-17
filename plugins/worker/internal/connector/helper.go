package connector

import (
	"context"
	"crypto/rand"
	"fmt"
	"net"
	"net/http"
	"net/http/httputil"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

// RemoteHTTP adapts Git's native helper to the allocation-only Unix socket.
func RemoteHTTP(name, slot string) error {
	return remoteHTTP(name, slot, "/worker-bridge/socket")
}
func remoteHTTP(name, slot, socket string) error {
	n, e := strconv.Atoi(slot)
	if e != nil || n < 0 || strconv.Itoa(n) != slot {
		return invalid
	}
	l, e := net.Listen("tcp4", "127.0.0.1:0")
	if e != nil {
		return e
	}
	defer l.Close()
	prefix := "/" + rand.Text() + "/"
	proxy := &httputil.ReverseProxy{Transport: &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", socket)
	}}, Rewrite: func(p *httputil.ProxyRequest) {
		p.Out.URL.Scheme = "http"
		p.Out.URL.Host = "worker"
		p.Out.URL.Path = "/" + slot + "/" + strings.TrimPrefix(p.In.URL.Path, prefix)
		p.Out.URL.RawPath = ""
	}}
	srv := &http.Server{ReadHeaderTimeout: 5 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, prefix) {
			w.WriteHeader(403)
			return
		}
		proxy.ServeHTTP(w, r)
	})}
	defer srv.Close()
	go srv.Serve(l)
	cmd := exec.Command("git", "remote-http", name, fmt.Sprintf("http://%s%s", l.Addr(), prefix))
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	cmd.Env = append(os.Environ(), "NO_PROXY=127.0.0.1", "no_proxy=127.0.0.1")
	return cmd.Run()
}
